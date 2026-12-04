package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
)

type course struct {
	ID          int64           `json:"id"`
	Name        string          `json:"name"`
	Level       string          `json:"level"`
	Description string          `json:"description"`
	Groups      json.RawMessage `json:"groups,omitempty"`
	Students    json.RawMessage `json:"students,omitempty"`
}

func initCourses(tx *sql.Tx) error {
	var installed bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='courses')").Scan(&installed); err != nil {
		return err
	}
	if installed {
		return initRoster(tx)
	}
	_, err := tx.Exec(`
		ALTER TABLE course_groups ADD COLUMN level TEXT NOT NULL DEFAULT '';
		ALTER TABLE course_groups ADD COLUMN topic TEXT NOT NULL DEFAULT '';
		ALTER TABLE course_groups ADD COLUMN color TEXT NOT NULL DEFAULT 'blue';
		CREATE TABLE courses (
			id INTEGER PRIMARY KEY, teacher_id INTEGER NOT NULL REFERENCES users(id),
			name TEXT NOT NULL, level TEXT NOT NULL, description TEXT NOT NULL
		);
		CREATE INDEX courses_by_teacher ON courses(teacher_id);
		CREATE TABLE course_group_links (
			course_id INTEGER NOT NULL REFERENCES courses(id), group_id INTEGER NOT NULL REFERENCES course_groups(id),
			PRIMARY KEY(course_id, group_id)
		);
		CREATE INDEX course_links_by_group ON course_group_links(group_id,course_id);
		CREATE TABLE course_students (
			course_id INTEGER NOT NULL REFERENCES courses(id), student_id INTEGER NOT NULL REFERENCES enrollments(student_id),
			PRIMARY KEY(course_id, student_id)
		);
		CREATE INDEX course_links_by_student ON course_students(student_id,course_id);
		CREATE VIEW course_members AS
			SELECT course_id, student_id FROM course_students
			UNION ALL
			SELECT links.course_id, gm.student_id FROM course_group_links links JOIN group_members gm ON gm.group_id=links.group_id;
	`)
	if err != nil {
		return err
	}
	return initRoster(tx)
}

func readCourses(ctx context.Context, tx *sql.Tx, u user) ([]course, error) {
	if u.Role == roleStudent {
		return queryList(ctx, tx, `SELECT id,name,level,description FROM courses WHERE teacher_id=?
			AND id IN (SELECT course_id FROM course_members WHERE student_id=?) ORDER BY name,id`,
			func(row *sql.Rows, c *course) error { return row.Scan(&c.ID, &c.Name, &c.Level, &c.Description) }, u.TeacherID, u.ID)
	}
	return queryList(ctx, tx, `SELECT id,name,level,description,
		CAST((SELECT json_group_array(group_id ORDER BY group_id) FROM course_group_links WHERE course_id=c.id) AS BLOB),
		CAST((SELECT json_group_array(student_id ORDER BY student_id) FROM course_students WHERE course_id=c.id) AS BLOB)
		FROM courses c WHERE teacher_id=? ORDER BY name,id`, func(row *sql.Rows, c *course) error {
		return row.Scan(&c.ID, &c.Name, &c.Level, &c.Description, &c.Groups, &c.Students)
	}, u.ID)
}

// Link replacement runs inside the caller's transaction. Selecting only the teacher's rows
// makes a foreign ID or a duplicate fail before the new selection can be committed.
func insertOwnedLinks(tx *sql.Tx, selection any, query string, entityID, teacherID int64) error {
	items, ok := selection.([]any)
	if !ok {
		return apiError{400, "Передайте список выбранных получателей."}
	}
	ids := make([]int, len(items))
	for i, item := range items {
		id, err := integerField(item, "Идентификатор", 1, 1<<52)
		if err != nil {
			return err
		}
		ids[i] = id
	}
	encoded, err := json.Marshal(ids)
	if err != nil {
		return err
	}
	result, err := tx.Exec(query, entityID, teacherID, string(encoded))
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count != int64(len(ids)) {
		return apiError{400, "Проверьте выбранные группы и учеников."}
	}
	return nil
}

func (a *app) saveCourse(w http.ResponseWriter, r apiRequest) error {
	name, err := textField(r.fields["name"], "Название курса", 120, false)
	if err != nil {
		return err
	}
	level, err := textField(r.fields["level"], "Уровень", 80, true)
	if err != nil {
		return err
	}
	description, err := textField(r.fields["description"], "Описание", 2000, true)
	if err != nil {
		return err
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id int64
	status := http.StatusCreated
	if r.Method == http.MethodPost {
		err = tx.QueryRow("INSERT INTO courses(teacher_id,name,level,description) VALUES(?,?,?,?) RETURNING id", r.user.ID, name, level, description).Scan(&id)
	} else {
		status = http.StatusOK
		err = tx.QueryRow("UPDATE courses SET name=?,level=?,description=? WHERE id=? AND teacher_id=? RETURNING id", name, level, description, r.PathValue("id"), r.user.ID).Scan(&id)
	}
	if err == sql.ErrNoRows {
		return apiError{404, "Курс не найден."}
	}
	if err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM course_group_links WHERE course_id=?", id); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM course_students WHERE course_id=?", id); err != nil {
		return err
	}
	if err = insertOwnedLinks(tx, r.fields["groups"], `INSERT INTO course_group_links SELECT ?,id FROM course_groups
		WHERE teacher_id=? AND id IN (SELECT value FROM json_each(?))`, id, r.user.ID); err != nil {
		return err
	}
	if err = insertOwnedLinks(tx, r.fields["students"], `INSERT INTO course_students SELECT ?,student_id FROM enrollments
		WHERE teacher_id=? AND student_id IN (SELECT value FROM json_each(?))`, id, r.user.ID); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	writeID(w, status, id)
	return nil
}

func (a *app) setStudentGroups(w http.ResponseWriter, r apiRequest) error {
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id int64
	err = tx.QueryRow("SELECT student_id FROM enrollments WHERE student_id=? AND teacher_id=?", r.PathValue("id"), r.user.ID).Scan(&id)
	if err == sql.ErrNoRows {
		return apiError{404, "Ученик не найден."}
	}
	if err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM group_members WHERE student_id=?", id); err != nil {
		return err
	}
	if err = insertOwnedLinks(tx, r.fields["groups"], `INSERT INTO group_members(student_id,group_id)
		SELECT ?,id FROM course_groups WHERE teacher_id=? AND id IN (SELECT value FROM json_each(?))`, id, r.user.ID); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	writeID(w, http.StatusOK, id)
	return nil
}
