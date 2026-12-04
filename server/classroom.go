package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
)

type publicationTarget struct {
	Archived  bool            `json:"archived,omitempty"`
	Audience  json.RawMessage `json:"audience,omitempty"`
	CourseIDs []int64         `json:"courseIds,omitempty"`
}

func (p *publicationTarget) scopeToStudent(courses map[int64]bool) error {
	var target recipients
	if err := json.Unmarshal(p.Audience, &target); err != nil {
		return err
	}
	for _, id := range target.Courses {
		if courses[id] {
			p.CourseIDs = append(p.CourseIDs, id)
		}
	}
	p.Audience = nil
	return nil
}

type assignment struct {
	StrictDeadline bool `json:"strictDeadline"`
	AllowRecording bool `json:"allowRecording"`
	HistoryOnly    bool `json:"historyOnly,omitempty"`
	publicationTarget
	ID          int64       `json:"id"`
	Title       string      `json:"title"`
	Module      string      `json:"module"`
	Description string      `json:"description"`
	DueAt       string      `json:"dueAt"`
	MaxScore    int         `json:"maxScore"`
	Submission  *submission `json:"submission"`
}

type pastSubmission struct {
	Late        bool    `json:"late"`
	ID          int64   `json:"id"`
	FileName    string  `json:"fileName"`
	SubmittedAt string  `json:"submittedAt"`
	Comment     string  `json:"comment"`
	Feedback    *string `json:"feedback"`
	ReviewedAt  *string `json:"reviewedAt"`
}

type submission struct {
	Late         bool             `json:"late"`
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
	StudentID    int64            `json:"studentId,omitempty"`
	StudentName  string           `json:"studentName"`
}

type material struct {
	publicationTarget
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	FileName    string `json:"fileName"`
	Bytes       int64  `json:"bytes"`
	CreatedAt   string `json:"createdAt"`
}

type lesson struct {
	publicationTarget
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
	ArchivedGroups  []archivedRoster `json:"archivedGroups,omitempty"`
	ArchivedCourses []archivedRoster `json:"archivedCourses,omitempty"`
	Courses         []course         `json:"courses"`
	Groups          []courseGroup    `json:"groups,omitempty"`
	Students        []enrollment     `json:"students,omitempty"`
	Enrollment      enrollment       `json:"enrollment"`
	User            user             `json:"user"`
	Assignments     []assignment     `json:"assignments"`
	Submissions     []submission     `json:"submissions"`
	Materials       []material       `json:"materials"`
	Lessons         []lesson         `json:"lessons"`
}

func (a *app) classroom(w http.ResponseWriter, r apiRequest) error {
	ctx := r.Context()
	tx, err := a.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	assignments, err := queryList(ctx, tx, `
		WITH current_assignments AS (`+visibleIDs("assignments", r.user)+`)
 SELECT id, title, module, description, due_at, max_score,archived,strict_deadline,allow_recording,CAST(COALESCE(audience,'null') AS BLOB)
		, id NOT IN (SELECT id FROM current_assignments)
 FROM assignments WHERE id IN (SELECT id FROM current_assignments)
 OR id IN (SELECT assignment_id FROM submissions WHERE student_id=? AND ?='student') ORDER BY due_at DESC, id DESC
	`, func(row *sql.Rows, a *assignment) error {
		return row.Scan(&a.ID, &a.Title, &a.Module, &a.Description, &a.DueAt, &a.MaxScore, &a.Archived, &a.StrictDeadline, &a.AllowRecording, &a.Audience, &a.HistoryOnly)
	}, r.user.ID, r.user.ID, r.user.Role)
	if err != nil {
		return err
	}

	isTeacher := r.user.Role == roleTeacher
	submissions, err := queryList(ctx, tx, `
		SELECT s.id, s.assignment_id, s.file_name, s.comment, s.submitted_at,s.late,
			s.score, s.feedback, s.graded_at, u.name, s.student_id, (s.score IS NULL AND s.graded_at IS NOT NULL), EXISTS(SELECT 1 FROM feedback_reads f WHERE f.submission_id=s.id AND f.graded_at=s.graded_at)
		FROM submissions s JOIN users u ON s.student_id = u.id
		WHERE `+submissionReadScope(r.user)+` ORDER BY s.submitted_at DESC
	`, func(row *sql.Rows, s *submission) error {
		return row.Scan(&s.ID, &s.AssignmentID, &s.FileName, &s.Comment, &s.SubmittedAt, &s.Late,
			&s.Score, &s.Feedback, &s.GradedAt, &s.StudentName, &s.StudentID, &s.Returned, &s.FeedbackRead)
	}, r.user.ID)
	if err != nil {
		return err
	}
	historyRows, err := tx.QueryContext(ctx, `SELECT h.submission_id,h.id,h.file_name,h.submitted_at,h.comment,h.feedback,h.reviewed_at,h.late
 FROM submission_history h JOIN submissions s ON s.id=h.submission_id WHERE `+submissionReadScope(r.user)+` ORDER BY h.id`, r.user.ID)
	if err != nil {
		return err
	}
	histories := map[int64][]pastSubmission{}
	for historyRows.Next() {
		var id int64
		var past pastSubmission
		if err := historyRows.Scan(&id, &past.ID, &past.FileName, &past.SubmittedAt, &past.Comment, &past.Feedback, &past.ReviewedAt, &past.Late); err != nil {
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
		SELECT id, title, description, file_name, length(file), created_at,archived,CAST(COALESCE(audience,'null') AS BLOB)
		FROM materials WHERE id IN (`+visibleIDs("materials", r.user)+`) ORDER BY created_at DESC, id DESC
	`, func(row *sql.Rows, m *material) error {
		return row.Scan(&m.ID, &m.Title, &m.Description, &m.FileName, &m.Bytes, &m.CreatedAt, &m.Archived, &m.Audience)
	}, r.user.ID)
	if err != nil {
		return err
	}
	lessons, err := queryList(ctx, tx, `
		SELECT l.id, l.title, l.description, l.platform, l.starts_at, l.duration, l.url,l.archived, CAST(COALESCE(l.audience,'null') AS BLOB), t.assignment_id,
 (SELECT json_group_array(material_id) FROM lesson_materials WHERE lesson_id=l.id) FROM lessons l LEFT JOIN lesson_tasks t ON t.lesson_id=l.id WHERE l.id IN (`+visibleIDs("lessons", r.user)+`) ORDER BY l.starts_at, l.id
	`, func(row *sql.Rows, l *lesson) error {
		var raw string
		if err := row.Scan(&l.ID, &l.Title, &l.Description, &l.Platform, &l.StartsAt, &l.Duration, &l.URL, &l.Archived, &l.Audience, &l.AssignmentID, &raw); err != nil {
			return err
		}
		return json.Unmarshal([]byte(raw), &l.MaterialIDs)
	}, r.user.ID)
	if err != nil {
		return err
	}
	err = tx.QueryRowContext(ctx, `SELECT u.name,u.initials,p.first_name,p.last_name,p.avatar
 FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.id=?`, r.user.ID).
		Scan(&r.user.Name, &r.user.Initials, &r.user.FirstName, &r.user.LastName, &r.user.Avatar)
	if err != nil {
		return err
	}
	students, err := readEnrollments(ctx, tx, r.user)
	if err != nil {
		return err
	}
	enrolled := enrollment{TeacherName: r.user.Name}
	if len(students) > 0 {
		enrolled = students[0]
	}
	courses, err := readCourses(ctx, tx, r.user)
	if err != nil {
		return err
	}
	var groups []courseGroup
	var archivedGroups, archivedCourses []archivedRoster
	if isTeacher {
		archivedGroups, err = readArchivedRoster(ctx, tx, r.user.ID, "course_groups")
		if err != nil {
			return err
		}
		archivedCourses, err = readArchivedRoster(ctx, tx, r.user.ID, "courses")
		if err != nil {
			return err
		}
		groups, err = queryList(ctx, tx, `SELECT g.id,g.name,g.level,g.topic,g.color,CASE WHEN EXISTS(SELECT 1 FROM accounts WHERE user_id=g.teacher_id) THEN g.invite_code ELSE '' END,(SELECT json_group_array(student_id) FROM group_members WHERE group_id=g.id) FROM course_groups g WHERE g.archived=0 AND g.teacher_id=? ORDER BY g.name`, func(row *sql.Rows, g *courseGroup) error {
			var raw string
			if err := row.Scan(&g.ID, &g.Name, &g.Level, &g.Topic, &g.Color, &g.InviteCode, &raw); err != nil {
				return err
			}
			return json.Unmarshal([]byte(raw), &g.Members)
		}, r.user.ID)
		if err != nil {
			return err
		}
	} else {
		visibleCourses := make(map[int64]bool, len(courses))
		for _, c := range courses {
			visibleCourses[c.ID] = true
		}
		visibleMaterials := map[int64]bool{}
		visibleTasks := map[int64]bool{}
		for i := range assignments {
			if err := assignments[i].scopeToStudent(visibleCourses); err != nil {
				return err
			}
			visibleTasks[assignments[i].ID] = true
		}
		for i := range materials {
			if err := materials[i].scopeToStudent(visibleCourses); err != nil {
				return err
			}
			visibleMaterials[materials[i].ID] = true
		}
		for i := range lessons {
			l := &lessons[i]
			if err := l.scopeToStudent(visibleCourses); err != nil {
				return err
			}
			if l.AssignmentID != nil && !visibleTasks[*l.AssignmentID] {
				l.AssignmentID = nil
			}
			ids := l.MaterialIDs[:0]
			for _, id := range l.MaterialIDs {
				if visibleMaterials[id] {
					ids = append(ids, id)
				}
			}
			l.MaterialIDs = ids
		}
		students = nil
	}
	if err := tx.Commit(); err != nil {
		return err
	}

	writeJSON(w, http.StatusOK, classroomState{
		ArchivedCourses: archivedCourses, ArchivedGroups: archivedGroups, Courses: courses, Groups: groups, Students: students, User: r.user, Enrollment: enrolled, Assignments: assignments, Submissions: submissions, Materials: materials, Lessons: lessons,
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
