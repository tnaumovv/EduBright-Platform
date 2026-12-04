package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
)

type enrolledGroup struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Level string `json:"level,omitempty"`
	Topic string `json:"topic,omitempty"`
}

type enrollment struct {
	Groups      []enrolledGroup `json:"groups,omitempty"`
	StudentID   int64           `json:"studentId"`
	TeacherName string          `json:"teacherName"`
	Email       string          `json:"email"`
	FirstName   string          `json:"firstName,omitempty"`
	LastName    string          `json:"lastName,omitempty"`
	StudentName string          `json:"studentName"`
	Mode        string          `json:"mode"`
	GroupName   string          `json:"groupName"`
}

func readEnrollments(ctx context.Context, tx *sql.Tx, user user) ([]enrollment, error) {
	return queryList(ctx, tx, `SELECT e.student_id,u.name,p.first_name,p.last_name,(SELECT json_group_array(json_object('id',g.id,'name',g.name,'level',g.level,'topic',g.topic) ORDER BY g.name,g.id)
 FROM course_groups g JOIN active_group_members gm ON gm.group_id=g.id WHERE gm.student_id=e.student_id AND g.teacher_id=e.teacher_id),teacher.name, COALESCE(a.email,'')
 FROM enrollments e JOIN users u ON u.id=e.student_id JOIN profiles p ON p.user_id=u.id
 JOIN users teacher ON teacher.id=e.teacher_id LEFT JOIN accounts a ON a.user_id=e.student_id
 WHERE e.teacher_id=? AND (e.student_id=? OR ?='teacher') ORDER BY u.name,e.student_id`,
		func(rows *sql.Rows, e *enrollment) error {
			var groups string
			if err := rows.Scan(&e.StudentID, &e.StudentName, &e.FirstName, &e.LastName, &groups, &e.TeacherName, &e.Email); err != nil {
				return err
			}
			if err := json.Unmarshal([]byte(groups), &e.Groups); err != nil {
				return err
			}
			e.Mode = "individual"
			if len(e.Groups) > 0 {
				e.Mode = "group"
				names := make([]string, len(e.Groups))
				for i, group := range e.Groups {
					names[i] = group.Name
				}
				e.GroupName = strings.Join(names, ", ")
			}
			return nil
		},
		user.TeacherID, user.ID, user.Role)
}

func (a *app) updateEnrollment(w http.ResponseWriter, r apiRequest) error {
	id, err := integerField(r.fields["studentId"], "Ученик", 1, 1<<31-1)
	if err != nil {
		return err
	}
	mode, _ := r.fields["mode"].(string)
	if mode != "group" && mode != "individual" {
		return apiError{400, "Выберите формат занятий."}
	}
	name := ""
	if mode == "group" {
		name, err = textField(r.fields["groupName"], "Название группы", 80, false)
		if err != nil {
			return err
		}
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(r.Context(), `UPDATE enrollments SET mode=?,group_name=? WHERE student_id=? AND teacher_id=?`, mode, name, id, r.user.ID)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return apiError{404, "Ученик не найден."}
	}
	if _, err = tx.Exec("DELETE FROM group_members WHERE student_id=? AND group_id IN (SELECT id FROM course_groups WHERE archived=0)", id); err != nil {
		return err
	}
	if mode == "group" {
		if _, err = tx.Exec("INSERT INTO course_groups(teacher_id,name) VALUES(?,?) ON CONFLICT DO NOTHING", r.user.ID, name); err != nil {
			return err
		}
		result, err := tx.Exec("INSERT INTO group_members SELECT id,? FROM course_groups WHERE archived=0 AND teacher_id=? AND name=?", id, r.user.ID, name)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if n == 0 {
			return apiError{409, "Группа находится в архиве."}
		}
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	writeID(w, http.StatusOK, int64(id))
	return nil
}
