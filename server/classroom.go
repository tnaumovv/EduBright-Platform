package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
)

type assignment struct {
	ID          int64       `json:"id"`
	Title       string      `json:"title"`
	Module      string      `json:"module"`
	Description string      `json:"description"`
	DueAt       string      `json:"dueAt"`
	MaxScore    int         `json:"maxScore"`
	Submission  *submission `json:"submission"`
}

type pastSubmission struct {
	ID          int64   `json:"id"`
	FileName    string  `json:"fileName"`
	SubmittedAt string  `json:"submittedAt"`
	Comment     string  `json:"comment"`
	Feedback    *string `json:"feedback"`
	ReviewedAt  *string `json:"reviewedAt"`
}

type submission struct {
	History      []pastSubmission `json:"history,omitempty"`
	Returned     bool             `json:"returned"`
	FeedbackRead bool             `json:"feedbackRead"`
	ID           int64            `json:"id"`
	AssignmentID int64            `json:"assignmentId"`
	FileName     string           `json:"fileName"`
	Comment      string           `json:"comment"`
	SubmittedAt  string           `json:"submittedAt"`
	Score        *int             `json:"score"`
	Feedback     *string          `json:"feedback"`
	GradedAt     *string          `json:"gradedAt"`
	StudentName  string           `json:"studentName"`
}

type material struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	FileName    string `json:"fileName"`
	Bytes       int64  `json:"bytes"`
	CreatedAt   string `json:"createdAt"`
}

type lesson struct {
	MaterialIDs  []int64 `json:"materialIds"`
	AssignmentID *int64  `json:"assignmentId,omitempty"`
	ID           int64   `json:"id"`
	Title        string  `json:"title"`
	Description  string  `json:"description"`
	Platform     string  `json:"platform"`
	StartsAt     string  `json:"startsAt"`
	Duration     int     `json:"duration"`
	URL          *string `json:"url"`
}

type classroomState struct {
	Enrollment  enrollment   `json:"enrollment"`
	User        user         `json:"user"`
	Assignments []assignment `json:"assignments"`
	Submissions []submission `json:"submissions"`
	Materials   []material   `json:"materials"`
	Lessons     []lesson     `json:"lessons"`
}

func (a *app) classroom(w http.ResponseWriter, r apiRequest) error {
	ctx := r.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	assignments, err := queryList(ctx, tx, `
		SELECT id, title, module, description, due_at, max_score
		FROM assignments ORDER BY due_at DESC, id DESC
	`, func(row *sql.Rows, a *assignment) error {
		return row.Scan(&a.ID, &a.Title, &a.Module, &a.Description, &a.DueAt, &a.MaxScore)
	})
	if err != nil {
		return err
	}

	isTeacher := r.user.Role == roleTeacher
	submissions, err := queryList(ctx, tx, `
		SELECT s.id, s.assignment_id, s.file_name, s.comment, s.submitted_at,
			s.score, s.feedback, s.graded_at, u.name, (s.score IS NULL AND s.graded_at IS NOT NULL), EXISTS(SELECT 1 FROM feedback_reads f WHERE f.submission_id=s.id AND f.graded_at=s.graded_at)
		FROM submissions s JOIN users u ON s.student_id = u.id
		WHERE (? = 1 OR s.student_id = ?) ORDER BY s.submitted_at DESC
	`, func(row *sql.Rows, s *submission) error {
		return row.Scan(&s.ID, &s.AssignmentID, &s.FileName, &s.Comment, &s.SubmittedAt,
			&s.Score, &s.Feedback, &s.GradedAt, &s.StudentName, &s.Returned, &s.FeedbackRead)
	}, isTeacher, r.user.ID)
	if err != nil {
		return err
	}
	historyRows, err := tx.QueryContext(ctx, `SELECT h.submission_id,h.id,h.file_name,h.submitted_at,h.comment,h.feedback,h.reviewed_at
 FROM submission_history h JOIN submissions s ON s.id=h.submission_id WHERE (? OR s.student_id=?) ORDER BY h.id`, isTeacher, r.user.ID)
	if err != nil {
		return err
	}
	histories := map[int64][]pastSubmission{}
	for historyRows.Next() {
		var id int64
		var past pastSubmission
		if err := historyRows.Scan(&id, &past.ID, &past.FileName, &past.SubmittedAt, &past.Comment, &past.Feedback, &past.ReviewedAt); err != nil {
			historyRows.Close()
			return err
		}
		histories[id] = append(histories[id], past)
	}
	historyRows.Close()
	if err := historyRows.Err(); err != nil {
		return err
	}
	for i := range submissions {
		submissions[i].History = histories[submissions[i].ID]
	}
	if !isTeacher {
		byAssignment := make(map[int64]*submission, len(submissions))
		for i := range submissions {
			s := &submissions[i]
			byAssignment[s.AssignmentID] = s
		}
		for i := range assignments {
			assignments[i].Submission = byAssignment[assignments[i].ID]
		}
		submissions = []submission{}
	}

	materials, err := queryList(ctx, tx, `
		SELECT id, title, description, file_name, length(file), created_at
		FROM materials ORDER BY created_at DESC, id DESC
	`, func(row *sql.Rows, m *material) error {
		return row.Scan(&m.ID, &m.Title, &m.Description, &m.FileName, &m.Bytes, &m.CreatedAt)
	})
	if err != nil {
		return err
	}
	lessons, err := queryList(ctx, tx, `
		SELECT l.id, l.title, l.description, l.platform, l.starts_at, l.duration, l.url, t.assignment_id,
 (SELECT json_group_array(material_id) FROM lesson_materials WHERE lesson_id=l.id) FROM lessons l LEFT JOIN lesson_tasks t ON t.lesson_id=l.id ORDER BY l.starts_at, l.id
	`, func(row *sql.Rows, l *lesson) error {
		var raw string
		if err := row.Scan(&l.ID, &l.Title, &l.Description, &l.Platform, &l.StartsAt, &l.Duration, &l.URL, &l.AssignmentID, &raw); err != nil {
			return err
		}
		return json.Unmarshal([]byte(raw), &l.MaterialIDs)
	})
	if err != nil {
		return err
	}
	err = tx.QueryRowContext(ctx, `SELECT u.name,u.initials,p.first_name,p.last_name,p.avatar
 FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=?`, r.user.ID).
		Scan(&r.user.Name, &r.user.Initials, &r.user.FirstName, &r.user.LastName, &r.user.Avatar)
	if err != nil {
		return err
	}
	enrolled, err := readEnrollment(ctx, tx, r.user)
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}

	writeJSON(w, http.StatusOK, classroomState{
		User: r.user, Enrollment: enrolled, Assignments: assignments, Submissions: submissions, Materials: materials, Lessons: lessons,
	})
	return nil
}

func queryList[T any](ctx context.Context, tx *sql.Tx, query string, scan func(*sql.Rows, *T) error, args ...any) ([]T, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []T{}
	for rows.Next() {
		var item T
		if err := scan(rows, &item); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}
