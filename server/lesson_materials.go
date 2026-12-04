package main

import (
	"database/sql"
	"net/http"
)

func initLessonMaterials(tx *sql.Tx) error {
	var exists bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_materials')").Scan(&exists); err != nil || exists {
		return err
	}
	_, err := tx.Exec(`CREATE TABLE lesson_materials (
 lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
 material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
 PRIMARY KEY (lesson_id, material_id)
 );
 INSERT INTO lesson_materials SELECT l.id,m.id FROM lessons l JOIN materials m
 ON (l.id=1 AND m.title='Шпаргалка по тонам' AND m.id=1)
 OR (l.id=2 AND m.title='Порядок черт' AND m.id=3)`)
	return err
}

func (a *app) setLessonMaterials(w http.ResponseWriter, r apiRequest) error {
	ids, ok := r.fields["materialIds"].([]any)
	if !ok {
		return apiError{400, "Выберите материалы курса."}
	}
	ctx := r.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var lessonID int64
	err = tx.QueryRowContext(ctx, "SELECT id FROM lessons WHERE id=? AND teacher_id=? AND archived=0", r.PathValue("id"), r.user.ID).Scan(&lessonID)
	if err == sql.ErrNoRows {
		return apiError{404, "Урок недоступен."}
	}
	if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM lesson_materials WHERE lesson_id=?", lessonID); err != nil {
		return err
	}
	for _, value := range ids {
		id, err := integerField(value, "Материал", 1, 1<<52)
		if err != nil {
			return err
		}
		result, err := tx.ExecContext(ctx, "INSERT INTO lesson_materials SELECT ?,id FROM materials WHERE id=? AND teacher_id=? AND archived=0 ON CONFLICT DO NOTHING", lessonID, id, r.user.ID)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count == 0 {
			return apiError{400, "Проверьте список выбранных материалов."}
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeID(w, http.StatusOK, lessonID)
	return nil
}
