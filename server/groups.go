package main

import (
	"database/sql"
	"encoding/json"
	"net/http"
)

type courseGroup struct {
	ID         int64   `json:"id"`
	Name       string  `json:"name"`
	Level      string  `json:"level"`
	Topic      string  `json:"topic"`
	Color      string  `json:"color"`
	InviteCode string  `json:"inviteCode,omitempty"`
	Members    []int64 `json:"members"`
}

func initGroups(tx *sql.Tx) error {
	var installed bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='course_groups')").Scan(&installed); err != nil || installed {
		return err
	}
	_, err := tx.Exec(`
 CREATE TABLE course_groups(id INTEGER PRIMARY KEY,teacher_id INTEGER NOT NULL REFERENCES users(id),name TEXT NOT NULL, UNIQUE(teacher_id,name));
 CREATE TABLE group_members(group_id INTEGER NOT NULL REFERENCES course_groups(id),student_id INTEGER NOT NULL REFERENCES enrollments(student_id),PRIMARY KEY(group_id,student_id));
 CREATE INDEX groups_by_student ON group_members(student_id,group_id);
 INSERT INTO course_groups(teacher_id,name) SELECT DISTINCT teacher_id,group_name FROM enrollments WHERE mode='group';
 INSERT INTO group_members SELECT g.id,e.student_id FROM enrollments e JOIN course_groups g ON g.teacher_id=e.teacher_id AND g.name=e.group_name WHERE e.mode='group';
 ALTER TABLE assignments ADD COLUMN audience TEXT;
 ALTER TABLE lessons ADD COLUMN audience TEXT;
 ALTER TABLE materials ADD COLUMN audience TEXT;
 `)
	return err
}

func (a *app) saveGroup(w http.ResponseWriter, r apiRequest) error {
	name, err := textField(r.fields["name"], "Название группы", 80, false)
	if err != nil {
		return err
	}
	level, err := groupSetting(r.fields, "level", "Уровень", 80)
	if err != nil {
		return err
	}
	topic, err := groupSetting(r.fields, "topic", "Тема", 200)
	if err != nil {
		return err
	}
	var color any
	if value, present := r.fields["color"]; present {
		switch value {
		case "blue", "rose", "jade", "amber", "violet":
			color = value
		default:
			return apiError{400, "Выберите цвет группы."}
		}
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id int64
	var duplicate bool
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM course_groups WHERE teacher_id=? AND name=? AND id!=?)", r.user.ID, name, r.PathValue("id")).Scan(&duplicate); err != nil {
		return err
	}
	if duplicate {
		return apiError{409, "Группа с таким названием уже есть."}
	}
	if r.Method == http.MethodPost {
		err = tx.QueryRow("INSERT INTO course_groups(teacher_id,name,level,topic,color) VALUES(?,?,COALESCE(?,''),COALESCE(?,''),COALESCE(?,'blue')) RETURNING id", r.user.ID, name, level, topic, color).Scan(&id)
	} else {
		err = tx.QueryRow("UPDATE course_groups SET name=?,level=COALESCE(?,level),topic=COALESCE(?,topic),color=COALESCE(?,color) WHERE id=? AND teacher_id=? AND archived=0 RETURNING id", name, level, topic, color, r.PathValue("id"), r.user.ID).Scan(&id)
	}
	if err == sql.ErrNoRows {
		return apiError{404, "Группа не найдена."}
	}
	if err != nil {
		return err
	}
	if err = groupRoster.save(tx, r.fields, id, r.user.ID, r.Method == http.MethodPost); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	writeID(w, 200, id)
	return nil
}

func groupSetting(fields map[string]any, key, label string, limit int) (any, error) {
	value, exists := fields[key]
	if !exists {
		return nil, nil
	}
	return textField(value, label, limit, true)
}

type recipients struct {
	Courses  []int64 `json:"courses"`
	Groups   []int64 `json:"groups"`
	Students []int64 `json:"students"`
}

// NULL denotes the whole course, including publications from before groups existed.
func publicationAudience(tx *sql.Tx, raw any, teacher int64, previous sql.NullString) (any, error) {
	if raw == nil {
		return nil, nil
	}
	var encoded []byte
	if s, ok := raw.(string); ok {
		encoded = []byte(s)
	} else {
		var err error
		encoded, err = json.Marshal(raw)
		if err != nil {
			return nil, err
		}
	}
	if string(encoded) == "null" {
		return nil, nil
	}
	var target recipients
	if err := json.Unmarshal(encoded, &target); err != nil || len(target.Courses)+len(target.Groups)+len(target.Students) == 0 {
		return nil, apiError{400, "Выберите хотя бы один курс, группу или ученика."}
	}
	for _, set := range []struct {
		ids          []int64
		query        string
		previousPath string
	}{
		{target.Courses, "SELECT count(*) FROM courses WHERE teacher_id=? AND id IN (SELECT value FROM json_each(?))", "$.courses"},
		{target.Groups, "SELECT count(*) FROM course_groups WHERE teacher_id=? AND id IN (SELECT value FROM json_each(?))", "$.groups"},
		{target.Students, "SELECT count(*) FROM enrollments WHERE teacher_id=? AND student_id IN (SELECT value FROM json_each(?))", ""},
	} {
		if len(set.ids) == 0 {
			continue
		}
		ids, err := json.Marshal(set.ids)
		if err != nil {
			return nil, err
		}
		query := set.query
		args := []any{teacher, string(ids)}
		if set.previousPath != "" {
			query += " AND (archived=0 OR id IN (SELECT value FROM json_each(?,?)))"
			args = append(args, previous, set.previousPath)
		}
		var count int
		if err = tx.QueryRow(query, args...).Scan(&count); err != nil {
			return nil, err
		}
		if count != len(set.ids) {
			return nil, apiError{400, "Выберите получателей своего курса."}
		}
	}
	normalized, err := json.Marshal(target)
	return string(normalized), err
}

// The same membership predicate guards lists, attachments, and submission writes.
// Table names are supplied only by the server's fixed queries.
func visibleIDs(table string, u user) string {
	if u.Role == roleTeacher {
		return "SELECT id FROM " + table + " WHERE teacher_id=?"
	}
	return "SELECT p.id FROM " + table + ` p JOIN enrollments e ON e.teacher_id=p.teacher_id WHERE e.student_id=? AND p.archived=0 AND
 (p.audience IS NULL OR e.student_id IN (SELECT value FROM json_each(p.audience,'$.students'))
 OR EXISTS(SELECT 1 FROM active_group_members gm WHERE gm.student_id=e.student_id AND gm.group_id IN (SELECT value FROM json_each(p.audience,'$.groups')))
 OR EXISTS(SELECT 1 FROM course_members cm WHERE cm.student_id=e.student_id AND cm.course_id IN (SELECT value FROM json_each(p.audience,'$.courses'))))`
}
