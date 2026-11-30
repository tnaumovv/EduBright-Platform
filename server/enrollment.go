package main

import (
	"context"
	"database/sql"
	"net/http"
)

type enrollment struct {
	StudentID   int64  `json:"studentId"`
	StudentName string `json:"studentName"`
	Mode        string `json:"mode"`
	GroupName   string `json:"groupName"`
}

func readEnrollment(ctx context.Context, tx *sql.Tx, user user) (enrollment, error) {
	var e enrollment
	err := tx.QueryRowContext(ctx, `SELECT e.student_id,u.name,e.mode,e.group_name
 FROM enrollments e JOIN users u ON u.id=e.student_id
 WHERE e.student_id=? OR ?='teacher' ORDER BY e.student_id LIMIT 1`, user.ID, user.Role).
		Scan(&e.StudentID, &e.StudentName, &e.Mode, &e.GroupName)
	return e, err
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
	result, err := a.db.ExecContext(r.Context(), `UPDATE enrollments SET mode=?,group_name=? WHERE student_id=?`, mode, name, id)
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
	writeID(w, http.StatusOK, int64(id))
	return nil
}
