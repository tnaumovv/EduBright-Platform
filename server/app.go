package main

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"strings"
	"time"
)

const (
	cookieName      = "edubright_session"
	sessionDuration = 7 * 24 * time.Hour
	roleStudent     = "student"
	roleTeacher     = "teacher"
	roleAny         = "any"
)

type app struct {
	classroomChanges classroomUpdates
	db               *sql.DB
	api              *http.ServeMux
	frontend         fs.FS
}

type user struct {
	TeacherID  int64  `json:"-"`
	Registered bool   `json:"registered,omitempty"`
	InviteCode string `json:"inviteCode,omitempty"`
	ID         int64  `json:"id"`
	Role       string `json:"role"`
	Name       string `json:"name"`
	FirstName  string `json:"firstName,omitempty"`
	LastName   string `json:"lastName,omitempty"`
	Avatar     string `json:"avatar,omitempty"`
	Initials   string `json:"initials"`
}

type apiRequest struct {
	*http.Request
	user        user
	sessionHash string
	fields      map[string]any
}

type endpoint func(http.ResponseWriter, apiRequest) error

type apiError struct {
	status  int
	message string
}

func (e apiError) Error() string { return e.message }

func newApp(dataPath, frontend string) (*app, error) {
	db, err := openDatabase(dataPath)
	if err != nil {
		return nil, err
	}
	a := &app{db: db, api: http.NewServeMux(), frontend: os.DirFS(frontend)}
	if err := a.initReader(); err != nil {
		db.Close()
		return nil, err
	}
	registerRosterRoutes(a)
	a.route("POST /api/session", "", a.startSession)
	a.route("POST /api/register", "", a.register)
	a.route("POST /api/login", "", a.login)
	a.route("POST /api/logout", roleAny, a.logout)
	a.classroomMutation("PUT /api/profile", roleAny, a.updateProfile)
	a.route("GET /api/classroom", roleAny, a.classroom)
	a.route("GET /api/classroom/updates", roleAny, a.watchClassroom)
	a.route("GET /api/classroom/group-updates", roleStudent, a.watchClassroom)
	a.route("POST /api/reader/segment", roleAny, a.segments)
	a.route("GET /api/pronunciation", roleAny, a.pronounce)
	a.classroomMutation("POST /api/courses", roleTeacher, a.saveCourse)
	a.classroomMutation("PUT /api/courses/{id}", roleTeacher, a.saveCourse)
	a.classroomMutation("PUT /api/students/{id}/groups", roleTeacher, a.setStudentGroups)
	a.classroomMutation("POST /api/groups", roleTeacher, a.saveGroup)
	a.classroomMutation("PUT /api/groups/{id}", roleTeacher, a.saveGroup)
	a.classroomMutation("PUT /api/enrollment", roleTeacher, a.updateEnrollment)
	a.classroomMutation("POST /api/assignments", roleTeacher, a.createAssignment)
	a.classroomMutation("POST /api/assignments/{id}/submit", roleStudent, a.submitAssignment)
	a.route("GET /api/submissions/{id}/file", roleAny, a.submissionFile)
	a.classroomMutation("PUT /api/submissions/{id}/feedback-read", roleStudent, a.markFeedbackRead)
	a.classroomMutation("POST /api/submissions/{id}/return", roleTeacher, a.returnSubmission)
	a.classroomMutation("POST /api/submissions/{id}/grade", roleTeacher, a.gradeSubmission)
	a.classroomMutation("POST /api/materials", roleTeacher, a.createMaterial)
	a.route("GET /api/materials/{id}/file", roleAny, a.materialFile)
	a.classroomMutation("POST /api/lessons", roleTeacher, a.saveLesson)
	a.classroomMutation("PUT /api/lessons/{id}/materials", roleTeacher, a.setLessonMaterials)
	a.classroomMutation("PUT /api/lessons/{id}", roleTeacher, a.saveLesson)
	a.registerPublicationRoutes()
	a.route("/", roleAny, func(http.ResponseWriter, apiRequest) error {
		return apiError{http.StatusNotFound, "Страница недоступна."}
	})
	return a, nil
}

func (a *app) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'")

	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
		w.Header().Set("Cache-Control", "no-store")
		if forbiddenOrigin(r) {
			writeAPIError(w, r, apiError{http.StatusForbidden, "Запрос с другого сайта отклонён."})
			return
		}
		a.api.ServeHTTP(w, r)
		return
	}
	a.serveFrontend(w, r)
}

func forbiddenOrigin(r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return false
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	origin := r.Header.Get("Origin")
	return r.Header.Get("Sec-Fetch-Site") == "cross-site" ||
		(origin != "" && origin != scheme+"://"+r.Host)
}

func (a *app) serveFrontend(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.NotFound(w, r)
		return
	}
	name := strings.TrimPrefix(r.URL.Path, "/")
	if name == "" {
		name = "index.html"
	}
	file, err := a.frontend.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()

	info, err := file.Stat()
	content, seekable := file.(io.ReadSeeker)
	if err != nil || !info.Mode().IsRegular() || !seekable {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, info.Name(), info.ModTime(), content)
}

func (a *app) route(pattern, role string, handle endpoint) {
	a.api.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
		if err := a.serveEndpoint(w, r, role, handle); err != nil {
			writeAPIError(w, r, err)
		}
	})
}

func (a *app) serveEndpoint(w http.ResponseWriter, r *http.Request, role string, handle endpoint) error {
	fields, err := readJSONFields(w, r)
	if err != nil {
		return err
	}
	current, hash, err := a.readSession(r)
	if err != nil {
		return err
	}
	if role != "" && current.ID == 0 {
		return apiError{http.StatusUnauthorized, "Откройте демонстрационный кабинет."}
	}
	if role != "" && role != roleAny && role != current.Role {
		return apiError{http.StatusForbidden, "Действие недоступно для этой роли."}
	}
	return handle(w, apiRequest{Request: r, user: current, sessionHash: hash, fields: fields})
}

func hashToken(token string) string {
	digest := sha256.Sum256([]byte(token))
	return hex.EncodeToString(digest[:])
}

func (a *app) readSession(r *http.Request) (user, string, error) {
	cookie, err := r.Cookie(cookieName)
	if err != nil || len(cookie.Value) != 64 || cookie.Value != strings.ToLower(cookie.Value) {
		return user{}, "", nil
	}
	if _, err := hex.DecodeString(cookie.Value); err != nil {
		return user{}, "", nil
	}

	hash := hashToken(cookie.Value)
	var current user
	err = a.db.QueryRowContext(r.Context(), `
		SELECT users.id, users.role, users.name, users.initials,
 CASE WHEN users.role='teacher' THEN users.id ELSE e.teacher_id END, acc.user_id IS NOT NULL, COALESCE(acc.invite_code,'')
		FROM users JOIN sessions ON sessions.user_id = users.id
		LEFT JOIN enrollments e ON e.student_id=users.id LEFT JOIN accounts acc ON acc.user_id=users.id
 WHERE sessions.token = ? AND sessions.expires_at > ?
	`, hash, time.Now().UnixMilli()).Scan(&current.ID, &current.Role, &current.Name, &current.Initials, &current.TeacherID, &current.Registered, &current.InviteCode)
	if errors.Is(err, sql.ErrNoRows) {
		return user{}, hash, nil
	}
	return current, hash, err
}

func (a *app) startSession(w http.ResponseWriter, r apiRequest) error {
	role, _ := r.fields["role"].(string)
	if role != roleStudent && role != roleTeacher {
		return apiError{http.StatusBadRequest, "Выберите кабинет ученика или преподавателя."}
	}

	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var current user
	err = tx.QueryRowContext(r.Context(), "SELECT id, role, name, initials FROM users WHERE role = ? AND id IN (1,2)", role).
		Scan(&current.ID, &current.Role, &current.Name, &current.Initials)
	if err != nil {
		return err
	}
	return finishSession(w, r, tx, current)
}

func finishSession(w http.ResponseWriter, r apiRequest, tx *sql.Tx, current user) error {
	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		return err
	}
	token := hex.EncodeToString(tokenBytes)
	now := time.Now()
	expires := now.Add(sessionDuration)
	if _, err := tx.ExecContext(r.Context(), "DELETE FROM sessions WHERE token = ? OR expires_at <= ?", r.sessionHash, now.UnixMilli()); err != nil {
		return err
	}
	if _, err := tx.ExecContext(r.Context(), "INSERT INTO sessions VALUES (?, ?, ?)", hashToken(token), current.ID, expires.UnixMilli()); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}

	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: token, Path: "/", Expires: expires,
		MaxAge: int(sessionDuration / time.Second), HttpOnly: true, Secure: r.TLS != nil, SameSite: http.SameSiteLaxMode,
	})
	writeJSON(w, http.StatusOK, current)
	return nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeAPIError(w http.ResponseWriter, r *http.Request, err error) {
	var problem apiError
	if !errors.As(err, &problem) {
		log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
		problem = apiError{http.StatusInternalServerError, "Произошла ошибка сервера. Попробуйте ещё раз."}
	}
	writeJSON(w, problem.status, map[string]string{"error": problem.message})
}

func writeID(w http.ResponseWriter, status int, id int64) {
	writeJSON(w, status, map[string]int64{"id": id})
}
