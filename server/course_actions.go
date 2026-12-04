package main

import (
	"bytes"
	"database/sql"
	"errors"
	"mime"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

func (a *app) createAssignment(w http.ResponseWriter, r apiRequest) error {
	title, err := textField(r.fields["title"], "Название", 120, false)
	if err != nil {
		return err
	}
	module, err := textField(r.fields["module"], "Модуль", 80, false)
	if err != nil {
		return err
	}
	description, err := textField(r.fields["description"], "Условие", 6000, false)
	if err != nil {
		return err
	}
	due, err := dateField(r.fields["dueAt"], "Срок сдачи")
	if err != nil {
		return err
	}
	maxScore, err := integerField(r.fields["maxScore"], "Максимальный балл", 1, 1000)
	if err != nil {
		return err
	}
	tx, audience, err := a.beginPublication(r, "assignments", r.fields["audience"])
	if err != nil {
		return err
	}
	defer tx.Rollback()
	strict, err := optionalBool(r.fields, "strictDeadline")
	if err != nil {
		return err
	}
	recording, err := optionalBool(r.fields, "allowRecording")
	if err != nil {
		return err
	}
	if r.Method == http.MethodPut {
		var oldMax int
		var graded bool
		err = tx.QueryRow(`SELECT max_score, EXISTS(SELECT 1 FROM submissions WHERE assignment_id=assignments.id AND score IS NOT NULL)
			FROM assignments WHERE id=? AND teacher_id=? AND archived=0`, r.PathValue("id"), r.user.ID).Scan(&oldMax, &graded)
		if errors.Is(err, sql.ErrNoRows) {
			return apiError{404, "Задание недоступно."}
		}
		if err != nil {
			return err
		}
		if oldMax != maxScore && graded {
			return apiError{409, "Нельзя изменить максимальный балл после выставления оценки."}
		}
		_, provided := r.fields["audience"]
		_, err = tx.Exec(`UPDATE assignments SET title=?, module=?, description=?, due_at=?, max_score=?,
			audience=CASE WHEN ? THEN ? ELSE audience END, strict_deadline=COALESCE(?,strict_deadline),
			allow_recording=COALESCE(?,allow_recording) WHERE id=?`, title, module, description, due, maxScore, provided, audience, strict, recording, r.PathValue("id"))
		if err != nil {
			return err
		}
		if err = tx.Commit(); err != nil {
			return err
		}
		writeJSON(w, http.StatusOK, true)
		return nil
	}
	row := tx.QueryRowContext(r.Context(), `
		INSERT INTO assignments (title, module, description, due_at, max_score, created_at, teacher_id,audience,strict_deadline,allow_recording)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?,0),COALESCE(?,0)) RETURNING id
	`, title, module, description, due, maxScore, time.Now().UTC().Format(isoDate), r.user.ID, audience, strict, recording)
	return commitPublication(w, tx, http.StatusCreated, row)
}

func (a *app) submitAssignment(w http.ResponseWriter, r apiRequest) error {
	ctx := r.Context()
	file, fields, err := readUpload(w, r.Request)
	if err != nil {
		return err
	}
	comment, err := textField(fields["comment"], "Комментарий", 1200, true)
	if err != nil {
		return err
	}
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var assignmentID int64
	var due string
	var strict bool
	err = tx.QueryRowContext(ctx, "SELECT id,due_at,strict_deadline FROM assignments WHERE id=? AND id IN ("+visibleIDs("assignments", r.user)+")", r.PathValue("id"), r.user.ID).Scan(&assignmentID, &due, &strict)
	if errors.Is(err, sql.ErrNoRows) {
		return apiError{404, "Задание недоступно."}
	}
	if err != nil {
		return err
	}
	now := time.Now().UTC().Format(isoDate)
	late := now > due
	if strict && late {
		return apiError{409, "Срок сдачи истёк. Приём работ закрыт."}
	}
	var id int64
	err = tx.QueryRowContext(ctx, `
		INSERT INTO submissions (assignment_id, student_id, file_name, file, comment, submitted_at,late)
		VALUES(?,?,?,?,?,?,?)
		ON CONFLICT (assignment_id, student_id) DO UPDATE SET file_name = excluded.file_name,
			file = excluded.file, late=excluded.late, comment = excluded.comment, submitted_at = excluded.submitted_at, feedback=NULL, graded_at=NULL
		WHERE submissions.score IS NULL AND (?='' OR ?=CAST(1+(SELECT count(*) FROM submission_history WHERE submission_id=submissions.id) AS TEXT))
 AND (submissions.graded_at IS NULL OR ?=submissions.graded_at)
		RETURNING id
	`, assignmentID, r.user.ID, file.name, file.contents, comment, now, late, fields["version"], fields["version"], fields["returnedAt"]).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		return apiError{http.StatusConflict, "Состояние работы изменилось. Обновите страницу перед отправкой."}
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeID(w, http.StatusCreated, id)
	return nil
}

func (a *app) gradeSubmission(w http.ResponseWriter, r apiRequest) error {
	ctx := r.Context()
	var maxScore int
	err := a.db.QueryRowContext(ctx, `
		SELECT a.max_score FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = ? AND a.teacher_id=?
	`, r.PathValue("id"), r.user.ID).Scan(&maxScore)
	if errors.Is(err, sql.ErrNoRows) {
		return apiError{http.StatusNotFound, "Работа недоступна."}
	}
	if err != nil {
		return err
	}
	score, err := integerField(r.fields["score"], "Оценка", 0, maxScore)
	if err != nil {
		return err
	}
	feedback, err := textField(r.fields["feedback"], "Комментарий", 4000, true)
	if err != nil {
		return err
	}
	if err := a.reviewCurrent(r, score, feedback, false); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, struct {
		Score    int    `json:"score"`
		Feedback string `json:"feedback"`
	}{score, feedback})
	return nil
}

func (a *app) createMaterial(w http.ResponseWriter, r apiRequest) error {
	fields := r.fields
	var file uploadedFile
	if r.Method == http.MethodPost || fields == nil {
		uploaded, values, err := readUpload(w, r.Request)
		if err != nil {
			return err
		}
		file = uploaded
		fields = make(map[string]any, len(values))
		for key, value := range values {
			fields[key] = value
		}
	}
	title, err := textField(fields["title"], "Название", 120, false)
	if err != nil {
		return err
	}
	description, err := textField(fields["description"], "Описание", 800, true)
	if err != nil {
		return err
	}
	raw, provided := fields["audience"]
	tx, audience, err := a.beginPublication(r, "materials", raw)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if r.Method == http.MethodPut {
		row := tx.QueryRowContext(r.Context(), `UPDATE materials SET title=?,description=?,
			file_name=COALESCE(NULLIF(?,''),file_name),file=COALESCE(?,file), audience=CASE WHEN ? THEN ? ELSE audience END
			WHERE id=? AND teacher_id=? AND archived=0 RETURNING id`, title, description, file.name, file.contents, provided, audience, r.PathValue("id"), r.user.ID)
		return commitPublication(w, tx, http.StatusOK, row)
	}
	row := tx.QueryRowContext(r.Context(), `
		INSERT INTO materials (title, description, file_name, file, created_at, teacher_id,audience) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
	`, title, description, file.name, file.contents, time.Now().UTC().Format(isoDate), r.user.ID, audience)
	return commitPublication(w, tx, http.StatusCreated, row)
}

func (a *app) submissionFile(w http.ResponseWriter, r apiRequest) error {
	var row *sql.Row
	if history := r.URL.Query().Get("history"); history != "" {
		row = a.db.QueryRowContext(r.Context(), `SELECT h.file_name,h.file FROM submission_history h JOIN submissions s ON s.id=h.submission_id
 WHERE h.id=? AND s.id=? AND `+submissionReadScope(r.user), history, r.PathValue("id"), r.user.ID)
	} else {
		row = a.db.QueryRowContext(r.Context(), `SELECT s.file_name,s.file FROM submissions s WHERE s.id=? AND `+submissionReadScope(r.user), r.PathValue("id"), r.user.ID)
	}
	return serveRecording(w, r, row)
}

func (a *app) materialFile(w http.ResponseWriter, r apiRequest) error {
	row := a.db.QueryRowContext(r.Context(), "SELECT file_name, file FROM materials WHERE id = ? AND id IN ("+visibleIDs("materials", r.user)+")", r.PathValue("id"), r.user.ID)
	return serveRecording(w, r, row)
}

func serveRecording(w http.ResponseWriter, r apiRequest, row *sql.Row) error {
	if r.URL.Query().Get("play") == "1" {
		var name string
		var contents []byte
		if err := row.Scan(&name, &contents); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return apiError{404, "Запись недоступна."}
			}
			return err
		}
		formats := map[string]string{".wav": "audio/wav", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".webm": "audio/webm", ".mp4": "audio/mp4"}
		kind, ok := formats[strings.ToLower(filepath.Ext(name))]
		if !ok {
			return apiError{415, "Формат записи не поддерживается."}
		}
		w.Header().Set("Content-Type", kind)
		http.ServeContent(w, r.Request, name, time.Time{}, bytes.NewReader(contents))
		return nil
	}
	return download(w, r, row)
}

func download(w http.ResponseWriter, r apiRequest, row *sql.Row) error {
	var name string
	var contents []byte
	if err := row.Scan(&name, &contents); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return apiError{http.StatusNotFound, "Файл недоступен."}
		}
		return err
	}
	disposition := mime.FormatMediaType("attachment", map[string]string{"filename": name})
	// Use the conventional UTF-8 spelling in the extended filename parameter.
	disposition = strings.Replace(disposition, "filename*=utf-8''", "filename*=UTF-8''", 1)
	w.Header().Set("Content-Disposition", disposition)
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(len(contents)))
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = w.Write(contents)
	}
	return nil
}

func (a *app) saveLesson(w http.ResponseWriter, r apiRequest) error {
	platform, _ := r.fields["platform"].(string)
	if platform != "zoom" && platform != "teams" {
		return apiError{http.StatusBadRequest, "Выберите Zoom или Microsoft Teams."}
	}
	title, err := textField(r.fields["title"], "Название", 120, false)
	if err != nil {
		return err
	}
	description, err := textField(r.fields["description"], "Описание", 1500, true)
	if err != nil {
		return err
	}
	startsAt, err := dateField(r.fields["startsAt"], "Начало урока")
	if err != nil {
		return err
	}
	duration, err := integerField(r.fields["duration"], "Длительность", 5, 480)
	if err != nil {
		return err
	}
	url, err := meetingURL(r.fields["url"], platform)
	if err != nil {
		return err
	}
	rawAudience, provided := r.fields["audience"]
	tx, audience, err := a.beginPublication(r, "lessons", rawAudience)
	if err != nil {
		return err
	}
	ctx := r.Context()
	defer tx.Rollback()
	if r.Method == http.MethodPut {
		row := tx.QueryRowContext(ctx, `
			UPDATE lessons SET title = ?, description = ?, platform = ?, starts_at = ?, duration = ?, url = ?, audience=CASE WHEN ? THEN ? ELSE audience END
			WHERE id = ? AND teacher_id=? AND archived=0 RETURNING id
		`, title, description, platform, startsAt, duration, url, provided, audience, r.PathValue("id"), r.user.ID)
		return commitPublication(w, tx, http.StatusOK, row)
	}
	row := tx.QueryRowContext(ctx, `
		INSERT INTO lessons (title, description, platform, starts_at, duration, url, teacher_id,audience) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
	`, title, description, platform, startsAt, duration, url, r.user.ID, audience)
	return commitPublication(w, tx, http.StatusCreated, row)
}

func created(w http.ResponseWriter, result sql.Result, err error) error {
	if err != nil {
		return err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return err
	}
	writeID(w, http.StatusCreated, id)
	return nil
}

func (a *app) markFeedbackRead(w http.ResponseWriter, r apiRequest) error {
	version, _ := r.fields["gradedAt"].(string)
	_, err := a.db.ExecContext(r.Context(), `INSERT INTO feedback_reads(submission_id,graded_at)
 SELECT id,graded_at FROM submissions WHERE id=? AND student_id=? AND graded_at=?
 ON CONFLICT(submission_id) DO UPDATE SET graded_at=excluded.graded_at`, r.PathValue("id"), r.user.ID, version)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, true)
	return nil
}

func (a *app) returnSubmission(w http.ResponseWriter, r apiRequest) error {
	feedback, err := textField(r.fields["feedback"], "Что нужно исправить", 4000, false)
	if err != nil {
		return err
	}
	if err := a.reviewCurrent(r, nil, feedback, true); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, true)
	return nil
}

func (a *app) reviewCurrent(r apiRequest, score any, feedback string, returning bool) error {
	var version any
	if raw, ok := r.fields["version"]; ok {
		n, err := integerField(raw, "Версия", 1, 1<<31-1)
		if err != nil {
			return err
		}
		version = n
	}
	now := time.Now().UTC().Format(isoDate)
	result, err := a.db.ExecContext(r.Context(), `UPDATE submissions SET score=?,feedback=?,graded_at=? WHERE id=?
 AND assignment_id IN (`+visibleIDs("assignments", r.user)+`) AND (? IS NULL OR ? <= (SELECT max_score FROM assignments WHERE id=assignment_id)) AND (score IS NOT NULL OR graded_at IS NULL) AND (NOT ? OR (score IS NULL AND EXISTS (SELECT 1 FROM assignments WHERE id=submissions.assignment_id AND archived=0 AND (strict_deadline=0 OR due_at>=?))))
 AND (? IS NULL OR ?=1+(SELECT count(*) FROM submission_history WHERE submission_id=submissions.id))`,
		score, feedback, now, r.PathValue("id"), r.user.ID, score, score, returning, now, version, version)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return apiError{409, "Работа изменилась. Обновите страницу перед проверкой."}
	}
	return nil
}
