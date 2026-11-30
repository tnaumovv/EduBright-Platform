package main

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type browser struct {
	t      *testing.T
	server *httptest.Server
	cookie *http.Cookie
}

func startTestServer(t *testing.T, dbPath, frontend string) *httptest.Server {
	t.Helper()
	app, err := newApp(dbPath, frontend)
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(app)
	t.Cleanup(func() {
		server.Close()
		if err := app.db.Close(); err != nil {
			t.Error(err)
		}
	})
	return server
}

func testServer(t *testing.T) *httptest.Server {
	t.Helper()
	return startTestServer(t, filepath.Join(t.TempDir(), "nested", "course.sqlite"), filepath.Join(t.TempDir(), "dist"))
}

func (b browser) request(method, path, contentType string, body io.Reader, headers map[string]string, want int) *http.Response {
	b.t.Helper()
	req, err := http.NewRequest(method, b.server.URL+path, body)
	if err != nil {
		b.t.Fatal(err)
	}
	if b.cookie != nil {
		req.AddCookie(b.cookie)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	for name, value := range headers {
		req.Header.Set(name, value)
	}
	res, err := b.server.Client().Do(req)
	if err != nil {
		b.t.Fatal(err)
	}
	b.t.Cleanup(func() { res.Body.Close() })
	if res.StatusCode != want {
		data, _ := io.ReadAll(res.Body)
		b.t.Fatalf("%s %s returned %d, want %d: %s", method, path, res.StatusCode, want, data)
	}
	return res
}

func (b browser) json(method, path string, data any, want int) *http.Response {
	b.t.Helper()
	body, err := json.Marshal(data)
	if err != nil {
		b.t.Fatal(err)
	}
	return b.request(method, path, "application/json", bytes.NewReader(body), nil, want)
}

func (b browser) upload(path, name, content string, fields map[string]string, want int) *http.Response {
	b.t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for key, value := range fields {
		if err := form.WriteField(key, value); err != nil {
			b.t.Fatal(err)
		}
	}
	file, err := form.CreateFormFile("file", name)
	if err != nil {
		b.t.Fatal(err)
	}
	if _, err := io.WriteString(file, content); err != nil {
		b.t.Fatal(err)
	}
	if err := form.Close(); err != nil {
		b.t.Fatal(err)
	}
	return b.request(http.MethodPost, path, form.FormDataContentType(), &body, nil, want)
}

func readJSON[T any](t *testing.T, res *http.Response) T {
	t.Helper()
	var value T
	if err := json.NewDecoder(res.Body).Decode(&value); err != nil {
		t.Fatal(err)
	}
	return value
}

func readBody(t *testing.T, res *http.Response) string {
	t.Helper()
	data, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func signIn(t *testing.T, server *httptest.Server, role string) browser {
	t.Helper()
	b := browser{t: t, server: server}
	res := b.json(http.MethodPost, "/api/session", map[string]any{"role": role}, http.StatusOK)
	cookies := res.Cookies()
	if len(cookies) != 1 || cookies[0].Name != "edubright_session" || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode || cookies[0].Path != "/" {
		t.Fatalf("unexpected session cookies: %v", cookies)
	}
	b.cookie = cookies[0]
	return b
}

func readID(t *testing.T, res *http.Response) json.Number {
	t.Helper()
	data := readJSON[struct{ ID json.Number }](t, res)
	if data.ID == "" || data.ID == "0" {
		t.Fatal("response did not include an ID")
	}
	return data.ID
}

func TestSubmitReplaceAndGrade(t *testing.T) {
	server := testServer(t)
	guest := browser{t: t, server: server}
	guest.request(http.MethodGet, "/api/classroom", "", nil, nil, http.StatusUnauthorized)
	student := signIn(t, server, "student")
	teacher := signIn(t, server, "teacher")
	student.json(http.MethodPost, "/api/assignments", map[string]any{}, http.StatusForbidden)

	assignment := map[string]any{
		"title": "Тренировка тонов", "module": "Пиньинь", "description": "Запишите четыре тона.",
		"dueAt": "2030-04-01T13:00:00.000Z", "maxScore": 20,
	}
	assignmentID := readID(t, teacher.json(http.MethodPost, "/api/assignments", assignment, http.StatusCreated))
	submit := "/api/assignments/" + assignmentID.String() + "/submit"
	id := readID(t, student.upload(submit, "answer.txt", "mā má", map[string]string{"fileName": "Тоны.txt"}, http.StatusCreated))
	replaced := readID(t, student.upload(submit, "answer.txt", "mā má mǎ mà", map[string]string{"fileName": "Тоны.txt", "comment": "Пример"}, http.StatusCreated))
	if replaced != id {
		t.Fatalf("replacement changed submission ID from %s to %s", id, replaced)
	}

	submission := "/api/submissions/" + id.String()
	download := teacher.request(http.MethodGet, submission+"/file", "", nil, nil, http.StatusOK)
	if got := readBody(t, download); got != "mā má mǎ mà" {
		t.Fatalf("download content: %q", got)
	}
	if got := download.Header.Get("Content-Disposition"); !strings.Contains(got, "filename*=UTF-8") {
		t.Fatalf("download did not preserve the Cyrillic filename: %q", got)
	}
	student.request(http.MethodGet, submission+"/file", "", nil, nil, http.StatusOK)
	guest.request(http.MethodGet, submission+"/file", "", nil, nil, http.StatusUnauthorized)

	grade := map[string]any{"score": 0, "feedback": "Хорошо звучит третий тон."}
	student.json(http.MethodPost, submission+"/grade", grade, http.StatusForbidden)
	teacher.json(http.MethodPost, submission+"/grade", map[string]any{"score": 21}, http.StatusBadRequest)
	teacher.json(http.MethodPost, submission+"/grade", grade, http.StatusOK)
	type state struct {
		Assignments []struct {
			ID         json.Number
			Title      string
			Submission *struct {
				Score    *int
				Feedback string
				Comment  string
			}
		}
		Submissions []struct {
			ID          json.Number
			StudentName string
		}
	}
	studentState := readJSON[state](t, student.request(http.MethodGet, "/api/classroom", "", nil, nil, http.StatusOK))
	if len(studentState.Submissions) != 0 || len(studentState.Assignments) != 6 {
		t.Fatalf("unexpected student classroom: %+v", studentState)
	}
	found := false
	for _, got := range studentState.Assignments {
		if got.ID != assignmentID {
			continue
		}
		found = true
		if got.Title != "Тренировка тонов" || got.Submission == nil ||
			got.Submission.Score == nil || *got.Submission.Score != 0 ||
			got.Submission.Feedback != grade["feedback"] || got.Submission.Comment != "Пример" {
			t.Fatalf("unexpected student result: %+v", got)
		}
	}
	if !found {
		t.Fatal("created assignment is missing from the student classroom")
	}

	teacherState := readJSON[state](t, teacher.request(http.MethodGet, "/api/classroom", "", nil, nil, http.StatusOK))
	if len(teacherState.Submissions) != 4 || teacherState.Submissions[0].ID != id || teacherState.Submissions[0].StudentName != "Алина Ким" {
		t.Fatalf("unexpected teacher submissions: %+v", teacherState.Submissions)
	}
	for _, assignment := range teacherState.Assignments {
		if assignment.Submission != nil {
			t.Fatalf("teacher assignment unexpectedly includes a submission: %+v", assignment)
		}
	}
	student.upload(submit, "answer.txt", "new answer", nil, http.StatusConflict)
}

func TestUploadMaterialAndEditMeeting(t *testing.T) {
	db := filepath.Join(t.TempDir(), "course.sqlite")
	server := startTestServer(t, db, t.TempDir())
	student := signIn(t, server, "student")
	teacher := signIn(t, server, "teacher")
	student.upload("/api/materials", "cards.txt", "你好", map[string]string{"title": "Карточки слов"}, http.StatusForbidden)
	teacher.upload("/api/materials", "cards.html", "你好", map[string]string{"title": "Карточки слов"}, http.StatusBadRequest)
	created := teacher.upload("/api/materials", "cards.txt", "你好", map[string]string{
		"title": "Карточки слов", "description": "Новая лексика",
	}, http.StatusCreated)
	materialID := readID(t, created)
	downloadPath := "/api/materials/" + materialID.String() + "/file"
	download := student.request(http.MethodGet, downloadPath, "", nil, nil, http.StatusOK)
	if got := readBody(t, download); got != "你好" {
		t.Fatalf("material content: %q", got)
	}

	lesson := map[string]any{
		"title": "Знакомство", "description": "Поприветствуем друг друга.", "platform": "zoom",
		"startsAt": "2030-04-01T18:00:00+05:00", "duration": 60, "url": "https://example.org/meeting",
	}
	teacher.json(http.MethodPost, "/api/lessons", lesson, http.StatusBadRequest)
	lesson["url"] = "https://zoom.us/j/1234567890"
	lessonID := readID(t, teacher.json(http.MethodPost, "/api/lessons", lesson, http.StatusCreated))
	meetingURL := "https://teams.microsoft.com/l/meetup-join/test"
	lesson["platform"], lesson["url"] = "teams", meetingURL
	teacher.json(http.MethodPut, "/api/lessons/"+lessonID.String(), lesson, http.StatusOK)

	reopened := startTestServer(t, db, t.TempDir())
	student.server = reopened
	state := readJSON[struct {
		Lessons []struct {
			ID       json.Number
			Platform string
			StartsAt string
			URL      *string
		}
	}](t, student.request(http.MethodGet, "/api/classroom", "", nil, nil, http.StatusOK))
	if len(state.Lessons) != 3 {
		t.Fatalf("want two seed lessons plus a saved lesson, got %+v", state)
	}
	found := false
	for _, saved := range state.Lessons {
		if saved.ID != lessonID {
			if saved.URL != nil {
				t.Fatalf("seed lesson unexpectedly has a meeting URL: %+v", saved)
			}
			continue
		}
		found = true
		if saved.Platform != "teams" || saved.StartsAt != "2030-04-01T13:00:00.000Z" ||
			saved.URL == nil || *saved.URL != meetingURL {
			t.Fatalf("reopened classroom returned unexpected lesson data: %+v", saved)
		}
	}
	if !found {
		t.Fatal("saved lesson is missing from the reopened classroom")
	}
	if got := readBody(t, student.request(http.MethodGet, downloadPath, "", nil, nil, http.StatusOK)); got != "你好" {
		t.Fatalf("reopened database returned unexpected material content: %q", got)
	}
}

func TestRejectCrossSiteSessionAndRotateToken(t *testing.T) {
	server := testServer(t)
	guest := browser{t: t, server: server}
	data := `{"role":"teacher"}`
	for _, headers := range []map[string]string{
		{"Origin": "https://example.org"},
		{"Sec-Fetch-Site": "cross-site"},
	} {
		guest.request(http.MethodPost, "/api/session", "application/json", strings.NewReader(data), headers, http.StatusForbidden)
	}
	guest.request(http.MethodPost, "/api/session", "application/json", strings.NewReader("{"), nil, http.StatusBadRequest)
	student := signIn(t, server, "student")
	current := student.request(http.MethodPost, "/api/session", "application/json", strings.NewReader(data), map[string]string{"Origin": server.URL}, http.StatusOK)
	newCookies := current.Cookies()
	if len(newCookies) != 1 || newCookies[0].Value == student.cookie.Value {
		t.Fatalf("expected a new session cookie, got %v", newCookies)
	}
	role := readJSON[struct{ Role string }](t, current)
	if role.Role != "teacher" {
		t.Fatalf("switched to unexpected role %q", role.Role)
	}
	student.request(http.MethodGet, "/api/classroom", "", nil, nil, http.StatusUnauthorized)
}

func TestServeBuiltViteAssets(t *testing.T) {
	frontend := t.TempDir()
	if err := os.Mkdir(filepath.Join(frontend, "assets"), 0o700); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{"index.html": "<title>EduBright</title>", "assets/app.js": "export {};"} {
		if err := os.WriteFile(filepath.Join(frontend, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	b := browser{t: t, server: startTestServer(t, ":memory:", frontend)}
	for path, want := range map[string]string{"/": "<title>EduBright</title>", "/assets/app.js": "export {};"} {
		res := b.request(http.MethodGet, path, "", nil, nil, http.StatusOK)
		if got := readBody(t, res); got != want {
			t.Fatalf("%s returned %q, want %q", path, got, want)
		}
	}
	b.request(http.MethodGet, "/assets/missing.js", "", nil, nil, http.StatusNotFound)
}
