package main

import (
	"fmt"
	"path/filepath"
	"slices"
	"testing"
)

func courseAccount(guest browser, role, email, code string) browser {
	guest.t.Helper()
	res := guest.json("POST", "/api/register", map[string]string{"role": role, "email": email, "firstName": "Имя", "lastName": "Ли", "password": "study-password", "code": code}, 200)
	guest.cookie = res.Cookies()[0]
	return guest
}

func courseClassroom(b browser) classroomState {
	return readJSON[classroomState](b.t, b.request("GET", "/api/classroom", "", nil, nil, 200))
}

func TestCourseContentFollowsCurrentEnrollment(t *testing.T) {
	db := filepath.Join(t.TempDir(), "course.sqlite")
	srv := startTestServer(t, db, t.TempDir())
	guest := browser{t: t, server: srv}
	teacher := courseAccount(guest, "teacher", "teacher@example.test", "")
	code := courseClassroom(teacher).User.InviteCode
	direct := courseAccount(guest, "student", "direct@example.test", code)
	grouped := courseAccount(guest, "student", "grouped@example.test", code)
	directID := courseClassroom(direct).User.ID
	groupedID := courseClassroom(grouped).User.ID
	group := readID(t, teacher.json("POST", "/api/groups", map[string]any{"name": "201", "members": []int{}, "level": "HSK 2", "topic": "Грамматика", "color": "rose"}, 200))
	data := map[string]any{"name": "Китайский", "description": "Первый курс", "level": "HSK 2", "groups": []any{group}, "students": []int64{directID}}
	course := readID(t, teacher.json("POST", "/api/courses", data, 201))
	hidden := readID(t, teacher.json("POST", "/api/courses", map[string]any{"name": "Отдельный курс", "groups": []int{}, "students": []int{}}, 201))
	audience := map[string]any{"courses": []any{course, hidden}}
	teacher.json("POST", "/api/lessons", map[string]any{"title": "Урок", "duration": 45, "platform": "zoom", "startsAt": "2030-12-02T14:00:00Z", "url": "https://zoom.us/j/12345678901", "audience": audience}, 201)
	task := readID(t, teacher.json("POST", "/api/assignments", map[string]any{"title": "Практика", "module": "Тоны", "description": "Запишите", "dueAt": "2030-12-10T10:00:00Z", "maxScore": 10, "audience": audience}, 201))
	file := readID(t, teacher.upload("/api/materials", "words.txt", "слова", map[string]string{"title": "Слова", "audience": fmt.Sprintf(`{"courses":[%s,%s]}`, course, hidden)}, 201))
	download := "/api/materials/" + file.String() + "/file"
	courseID, err := course.Int64()
	if err != nil {
		t.Fatal(err)
	}
	checkContent := func(b browser, count int) {
		t.Helper()
		c := courseClassroom(b)
		if len(c.Assignments) != count || len(c.Lessons) != count || len(c.Materials) != count {
			t.Fatalf("student %d: incorrect course publications", c.User.ID)
		}
		if count > 0 {
			for _, p := range []publicationTarget{c.Assignments[0].publicationTarget, c.Lessons[0].publicationTarget, c.Materials[0].publicationTarget} {
				if len(p.Audience) != 0 || !slices.Equal(p.CourseIDs, []int64{courseID}) {
					t.Fatalf("student received wrong target: %+v", p)
				}
			}
		}
	}
	checkContent(direct, 1)
	checkContent(grouped, 0)
	grouped.request("GET", download, "", nil, nil, 404)
	profile := fmt.Sprintf("/api/students/%d/groups", groupedID)
	teacher.json("PUT", profile, map[string]any{"groups": []any{group}}, 200)
	checkContent(grouped, 1)
	grouped.request("GET", download, "", nil, nil, 200)
	submission := readID(t, grouped.upload("/api/assignments/"+task.String()+"/submit", "answer.txt", "ответ", nil, 201))
	if s := courseClassroom(teacher).Submissions; len(s) != 1 || s[0].StudentID != groupedID {
		t.Fatalf("teacher cannot identify submitter: %+v", s)
	}
	teacher.json("PUT", "/api/groups/"+group.String(), map[string]any{"name": "202", "members": []int64{groupedID}}, 200)
	reopened := startTestServer(t, db, t.TempDir())
	grouped.server, teacher.server, direct.server = reopened, reopened, reopened
	type state struct {
		Courses  []map[string]any
		Groups   []struct{ Name, Level, Topic, Color string }
		Students []struct{ Email string }
	}
	get := func(b browser) state {
		return readJSON[state](t, b.request("GET", "/api/classroom", "", nil, nil, 200))
	}
	saved := get(teacher)
	if len(saved.Courses) != 2 || saved.Courses[0]["name"] != "Китайский" || saved.Courses[0]["description"] != "Первый курс" || saved.Courses[0]["level"] != "HSK 2" || len(saved.Courses[0]["groups"].([]any)) != 1 || len(saved.Courses[0]["students"].([]any)) != 1 {
		t.Fatalf("lost course: %+v", saved.Courses)
	}
	if len(saved.Groups) != 1 || saved.Groups[0].Name != "202" || saved.Groups[0].Level != "HSK 2" || saved.Groups[0].Topic != "Грамматика" || saved.Groups[0].Color != "rose" {
		t.Fatalf("lost group settings: %+v", saved.Groups)
	}
	if len(saved.Students) != 2 || saved.Students[0].Email != "direct@example.test" {
		t.Fatalf("student contacts: %+v", saved.Students)
	}
	studentCourses := get(grouped).Courses
	if len(studentCourses) != 1 {
		t.Fatalf("student courses: %+v", studentCourses)
	}
	for _, field := range []string{"groups", "students"} {
		if _, exists := studentCourses[0][field]; exists {
			t.Fatal("student received course roster")
		}
	}
	teacher.json("POST", "/api/submissions/"+submission.String()+"/grade", map[string]any{"score": 9, "feedback": "Хорошая работа", "version": 1}, 200)
	teacher.json("PUT", profile, map[string]any{"groups": []int{}}, 200)
	retained := courseClassroom(grouped)
	if len(retained.Assignments) != 1 || !retained.Assignments[0].HistoryOnly || retained.Assignments[0].Submission == nil || len(retained.Lessons) != 0 || len(retained.Materials) != 0 {
		t.Fatalf("invalid learning history after transfer: %+v", retained)
	}
	work := retained.Assignments[0].Submission
	if work.Score == nil || *work.Score != 9 || work.Feedback == nil || *work.Feedback != "Хорошая работа" {
		t.Fatalf("grade or teacher feedback lost after transfer: %+v", work)
	}
	if len(get(grouped).Courses) != 0 {
		t.Fatal("lost membership but kept course")
	}
	grouped.request("GET", download, "", nil, nil, 404)
	grouped.request("GET", "/api/submissions/"+submission.String()+"/file", "", nil, nil, 200)
	direct.request("GET", "/api/submissions/"+submission.String()+"/file", "", nil, nil, 404)
	grouped.upload("/api/assignments/"+task.String()+"/submit", "revised.txt", "ответ", nil, 404)
	data["name"] = "Продолжение"
	data["students"] = []int64{groupedID}
	teacher.json("PUT", "/api/courses/"+course.String(), data, 200)
	checkContent(grouped, 1)
	checkContent(direct, 0)
}

func TestCourseTeacherBoundaries(t *testing.T) {
	srv := testServer(t)
	guest := browser{t: t, server: srv}
	teacher := courseAccount(guest, "teacher", "owner@example.test", "")
	other := courseAccount(guest, "teacher", "other@example.test", "")
	pupil := courseAccount(guest, "student", "pupil@example.test", courseClassroom(teacher).User.InviteCode)
	id := courseClassroom(pupil).User.ID
	group := readID(t, other.json("POST", "/api/groups", map[string]any{"name": "Другие", "members": []any{}}, 200))
	params := map[string]any{"name": "Курс", "groups": []any{}, "students": []any{}}
	course := readID(t, teacher.json("POST", "/api/courses", params, 201))
	path := "/api/courses/" + course.String()
	pupil.json("PUT", path, params, 403)
	other.json("PUT", path, params, 404)
	other.json("PUT", fmt.Sprintf("/api/students/%d/groups", id), map[string]any{"groups": []any{group}}, 404)
	teacher.json("PUT", fmt.Sprintf("/api/students/%d/groups", id), map[string]any{"groups": []any{group}}, 400)
	params["groups"] = []any{group}
	teacher.json("PUT", path, params, 400)
	params["groups"], params["students"] = []any{}, []int64{id}
	other.json("POST", "/api/courses", params, 400)
	other.upload("/api/materials", "words.txt", "слова", map[string]string{"title": "Слова", "audience": fmt.Sprintf(`{"courses":[%s]}`, course)}, 400)
}
