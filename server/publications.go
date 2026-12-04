package main

import (
	"database/sql"
	"net/http"
)

// Apply the schema change and backfill together so restarting cannot relabel later submissions.
func initPublications(tx *sql.Tx) error {
	var installed bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM pragma_table_info('assignments') WHERE name='archived')").Scan(&installed); err != nil || installed {
		return err
	}
	_, err := tx.Exec(`
 ALTER TABLE assignments ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE materials ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE lessons ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE assignments ADD COLUMN strict_deadline INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE assignments ADD COLUMN allow_recording INTEGER NOT NULL DEFAULT 0;
 UPDATE assignments SET allow_recording=1 WHERE id IN (SELECT assignment_id FROM lesson_tasks);
 ALTER TABLE submissions ADD COLUMN late INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE submission_history ADD COLUMN late INTEGER NOT NULL DEFAULT 0;
 UPDATE submissions SET late=submitted_at>(SELECT due_at FROM assignments WHERE id=assignment_id);
 UPDATE submission_history SET late=submitted_at>(SELECT a.due_at FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.id=submission_history.submission_id);
 DROP TRIGGER archive_submission;
 CREATE TRIGGER archive_submission BEFORE UPDATE OF file ON submissions BEGIN
 INSERT INTO submission_history(submission_id,file_name,file,comment,submitted_at,feedback,reviewed_at,late)
 VALUES(OLD.id,OLD.file_name,OLD.file,OLD.comment,OLD.submitted_at,OLD.feedback,OLD.graded_at,OLD.late);
 END;`)
	return err
}

func (a *app) registerPublicationRoutes() {
	a.classroomMutation("PUT /api/assignments/{id}", roleTeacher, a.createAssignment)
	a.classroomMutation("PUT /api/materials/{id}", roleTeacher, a.createMaterial)
	for _, table := range []string{"assignments", "materials", "lessons"} {
		a.classroomMutation("DELETE /api/"+table+"/{id}", roleTeacher, a.withdrawPublication(table))
	}
}

func (a *app) withdrawPublication(table string) endpoint {
	return func(w http.ResponseWriter, r apiRequest) error {
		result, err := a.db.ExecContext(r.Context(), "UPDATE "+table+" SET archived=1 WHERE id=? AND teacher_id=?", r.PathValue("id"), r.user.ID)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count == 0 {
			return apiError{404, "Публикация недоступна."}
		}
		writeJSON(w, http.StatusOK, true)
		return nil
	}
}

func optionalBool(fields map[string]any, key string) (any, error) {
	value, provided := fields[key]
	if !provided {
		return nil, nil
	}
	if enabled, ok := value.(bool); ok {
		return enabled, nil
	}
	return nil, apiError{400, "Проверьте настройки задания."}
}

// Validate recipients against the same snapshot used for the write.
// An archived course or group can be retained only on a publication that already targets it.
func (a *app) beginPublication(r apiRequest, table string, raw any) (*sql.Tx, any, error) {
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return nil, nil, err
	}
	var previous sql.NullString
	if r.Method == http.MethodPut {
		err = tx.QueryRow("SELECT audience FROM "+table+" WHERE id=? AND teacher_id=? AND archived=0", r.PathValue("id"), r.user.ID).Scan(&previous)
		if err != nil {
			tx.Rollback()
			if err == sql.ErrNoRows {
				return nil, nil, apiError{404, "Публикация недоступна."}
			}
			return nil, nil, err
		}
	}
	audience, err := publicationAudience(tx, raw, r.user.ID, previous)
	if err != nil {
		tx.Rollback()
		return nil, nil, err
	}
	return tx, audience, nil
}

func commitPublication(w http.ResponseWriter, tx *sql.Tx, status int, row *sql.Row) error {
	var id int64
	if err := row.Scan(&id); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeID(w, status, id)
	return nil
}
