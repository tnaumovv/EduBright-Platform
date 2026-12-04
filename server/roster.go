package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"
)

func registerRosterRoutes(a *app) {
	a.classroomMutation("POST /api/groups/{id}/archive", roleTeacher, a.archiveGroup)
	a.classroomMutation("POST /api/courses/{id}/archive", roleTeacher, a.archiveCourse)
	a.classroomMutation("POST /api/groups/{id}/restore", roleTeacher, a.restoreGroup)
	a.classroomMutation("POST /api/courses/{id}/restore", roleTeacher, a.restoreCourse)
	a.classroomMutation("PUT /api/students/{id}/name", roleTeacher, a.correctStudentName)
}

func initRoster(tx *sql.Tx) error {
	var installed bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM pragma_table_info('course_groups') WHERE name='archived')").Scan(&installed); err != nil {
		return err
	}
	if !installed {
		_, err := tx.Exec(`
		ALTER TABLE course_groups ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
		ALTER TABLE courses ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
		ALTER TABLE course_groups ADD COLUMN invite_code TEXT;
		CREATE UNIQUE INDEX group_invite_codes ON course_groups(invite_code);
		UPDATE course_groups SET invite_code='G-' || hex(randomblob(10));
		CREATE TRIGGER group_invite_after_insert AFTER INSERT ON course_groups
		BEGIN UPDATE course_groups SET invite_code='G-' || hex(randomblob(10)) WHERE id=NEW.id; END;
		`)
		if err != nil {
			return err
		}
	}
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='view' AND name='active_group_members')").Scan(&installed); err != nil || installed {
		return err
	}
	_, err := tx.Exec(`
		CREATE VIEW active_group_members AS
			SELECT gm.group_id,gm.student_id FROM group_members gm JOIN course_groups g ON g.id=gm.group_id WHERE g.archived=0;
		DROP VIEW course_members;
		CREATE VIEW course_members AS
			SELECT cs.course_id,cs.student_id FROM course_students cs JOIN courses c ON c.id=cs.course_id WHERE c.archived=0
			UNION ALL
			SELECT l.course_id, gm.student_id FROM course_group_links l JOIN courses c ON c.id=l.course_id
				JOIN active_group_members gm ON gm.group_id=l.group_id WHERE c.archived=0;
	`)
	return err
}

func rosterIDs(raw any) ([]int64, error) {
	values, ok := raw.([]any)
	if !ok {
		return nil, apiError{400, "Передайте список выбранных получателей."}
	}
	ids := make([]int64, len(values))
	for i, item := range values {
		id, err := integerField(item, "Идентификатор", 1, 1<<52)
		if err != nil {
			return nil, err
		}
		ids[i] = int64(id)
	}
	slices.Sort(ids)
	if len(slices.Compact(ids)) != len(ids) {
		return nil, apiError{400, "Проверьте выбранные группы и учеников."}
	}
	return ids, nil
}

const rosterConflict = "Состав изменился в другом окне. Обновите список участников и проверьте выбор."

// Each scope is a fixed, server-owned SQL fragment and includes a single owner placeholder.
// Archived links stay in their original tables and never participate in active selections.
type rosterLinks struct {
	field, baseline        string
	column, source, insert string
}

var groupRoster = rosterLinks{
	"members", "baseMembers", "student_id", "group_members WHERE group_id=?",
	`INSERT INTO group_members SELECT ?,student_id FROM enrollments WHERE teacher_id=? AND student_id IN (SELECT value FROM json_each(?))`,
}
var studentGroups = rosterLinks{
	"groups", "baseGroups", "group_id", "group_members WHERE student_id=? AND group_id IN (SELECT id FROM course_groups WHERE archived=0)",
	`INSERT INTO group_members(student_id,group_id) SELECT ?,id FROM course_groups WHERE archived=0 AND teacher_id=? AND id IN (SELECT value FROM json_each(?))`,
}
var courseGroups = rosterLinks{
	"groups", "baseGroups", "group_id", "course_group_links WHERE course_id=? AND group_id IN (SELECT id FROM course_groups WHERE archived=0)",
	`INSERT INTO course_group_links SELECT ?,id FROM course_groups WHERE archived=0 AND teacher_id=? AND id IN (SELECT value FROM json_each(?))`,
}
var courseStudents = rosterLinks{
	"students", "baseStudents", "student_id", "course_students WHERE course_id=?",
	`INSERT INTO course_students SELECT ?,student_id FROM enrollments WHERE teacher_id=? AND student_id IN (SELECT value FROM json_each(?))`,
}

func (links rosterLinks) save(tx *sql.Tx, fields map[string]any, ownerID, teacherID int64, creating bool) error {
	value, included := fields[links.field]
	if !included && !creating {
		return nil
	}
	ids, err := rosterIDs(value)
	if err != nil {
		return err
	}
	if !creating {
		var raw string
		query := "SELECT json_group_array(" + links.column + " ORDER BY " + links.column + ") FROM " + links.source
		if err := tx.QueryRow(query, ownerID).Scan(&raw); err != nil {
			return err
		}
		var current []int64
		if err := json.Unmarshal([]byte(raw), &current); err != nil {
			return err
		}
		if slices.Equal(ids, current) {
			return nil
		}
		if baseValue, present := fields[links.baseline]; present {
			base, err := rosterIDs(baseValue)
			if err != nil {
				return err
			}
			if slices.Equal(ids, base) {
				return nil
			}
			if !slices.Equal(base, current) {
				return apiError{http.StatusConflict, rosterConflict}
			}
		} else if links.field == "members" {
			// Group metadata forms predating baseline support also posted every checkbox.
			return apiError{http.StatusConflict, rosterConflict}
		}
		if _, err := tx.Exec("DELETE FROM "+links.source, ownerID); err != nil {
			return err
		}
	}
	return insertOwnedLinks(tx, ids, links.insert, ownerID, teacherID)
}

type archivedRoster struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

func readArchivedRoster(ctx context.Context, tx *sql.Tx, teacherID int64, table string) ([]archivedRoster, error) {
	return queryList(ctx, tx, "SELECT id,name FROM "+table+" WHERE archived=1 AND teacher_id=? ORDER BY name,id",
		func(rows *sql.Rows, item *archivedRoster) error { return rows.Scan(&item.ID, &item.Name) }, teacherID)
}

func (a *app) archiveGroup(w http.ResponseWriter, r apiRequest) error {
	return a.setRosterStatus(w, r, "UPDATE course_groups SET archived=1,invite_code=NULL WHERE id=? AND teacher_id=? RETURNING id", "Группа не найдена.")
}

func (a *app) archiveCourse(w http.ResponseWriter, r apiRequest) error {
	return a.setRosterStatus(w, r, "UPDATE courses SET archived=1 WHERE id=? AND teacher_id=? RETURNING id", "Курс не найден.")
}

func (a *app) restoreGroup(w http.ResponseWriter, r apiRequest) error {
	return a.setRosterStatus(w, r, "UPDATE course_groups SET archived=0,invite_code=COALESCE(invite_code,'G-' || hex(randomblob(10))) WHERE id=? AND teacher_id=? RETURNING id", "Группа не найдена.")
}

func (a *app) restoreCourse(w http.ResponseWriter, r apiRequest) error {
	return a.setRosterStatus(w, r, "UPDATE courses SET archived=0 WHERE id=? AND teacher_id=? RETURNING id", "Курс не найден.")
}

func (a *app) setRosterStatus(w http.ResponseWriter, r apiRequest, update, missing string) error {
	var id int64
	err := a.db.QueryRowContext(r.Context(), update, r.PathValue("id"), r.user.ID).Scan(&id)
	if err == sql.ErrNoRows {
		return apiError{404, missing}
	}
	if err != nil {
		return err
	}
	writeID(w, http.StatusOK, id)
	return nil
}

func (a *app) correctStudentName(w http.ResponseWriter, r apiRequest) error {
	first, err := textField(r.fields["firstName"], "Имя", 60, false)
	if err != nil {
		return err
	}
	last, err := textField(r.fields["lastName"], "Фамилия", 60, false)
	if err != nil {
		return err
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	f, _ := utf8.DecodeRuneInString(first)
	l, _ := utf8.DecodeRuneInString(last)
	var id int64
	err = tx.QueryRow(`UPDATE users SET name=?, initials=? WHERE role='student' AND id=?
		AND EXISTS (SELECT 1 FROM enrollments WHERE student_id=users.id AND teacher_id=?) RETURNING id`,
		first+" "+last, strings.ToUpper(string([]rune{f, l})), r.PathValue("id"), r.user.ID).Scan(&id)
	if err == sql.ErrNoRows {
		return apiError{404, "Ученик не найден."}
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec("UPDATE profiles SET first_name=?,last_name=? WHERE user_id=?", first, last, id); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeID(w, http.StatusOK, id)
	return nil
}
