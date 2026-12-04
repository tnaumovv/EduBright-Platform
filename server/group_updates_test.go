package main

import (
	"bufio"
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
)

func openUpdates(t *testing.T, account browser, path string) func() {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	t.Cleanup(cancel)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, account.server.URL+path, nil)
	if err != nil {
		t.Fatal(err)
	}
	req.AddCookie(account.cookie)
	res, err := account.server.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { res.Body.Close() })
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Type") != "text/event-stream" {
		t.Fatal("account did not establish an event stream", res.Status)
	}
	stream := bufio.NewReader(res.Body)
	next := func() {
		t.Helper()
		event, err := stream.ReadString('\n')
		if err != nil || event != "data: refresh\n" {
			t.Fatalf("expected refresh event, got %q: %v", event, err)
		}
		if line, err := stream.ReadString('\n'); err != nil || line != "\n" {
			t.Fatal("incomplete event")
		}
	}
	next() // Every connection starts by catching up.
	return next
}

func TestStudentReceivesCommittedGroupChanges(t *testing.T) {
	srv := testServer(t)
	teacher := signIn(t, srv, roleTeacher)
	student := signIn(t, srv, roleStudent)
	before := courseClassroom(student).Enrollment
	next := openUpdates(t, student, "/api/classroom/group-updates")
	id := readID(t, teacher.json("POST", "/api/groups", map[string]any{"name": "202", "members": []int{}}, 200))
	next()
	path := fmt.Sprintf("/api/students/%d/groups", before.StudentID)
	teacher.json("PUT", path, map[string]any{"groups": []any{id}}, 200)
	next()
	teacher.json("PUT", "/api/groups/"+id.String(), map[string]any{"name": "302", "level": "HSK 2", "topic": "Тоны", "members": []int64{before.StudentID}}, 200)
	next()
	current := courseClassroom(student).Enrollment
	if len(current.Groups) != 1 || current.GroupName != "302" || current.Groups[0].Name != "302" || current.Groups[0].Level != "HSK 2" || current.Groups[0].Topic != "Тоны" {
		t.Fatalf("wrong group after rename: %+v", current)
	}
	teacher.json("PUT", path, map[string]any{"groups": []int{}}, 200)
	next()
	if removed := courseClassroom(student).Enrollment; len(removed.Groups) != 0 || removed.Mode != "individual" || removed.GroupName != "" {
		t.Fatalf("old group after removal: %+v", removed)
	}
}

func TestClassroomUpdatesForTeacherAndStudent(t *testing.T) {
	srv := testServer(t)
	teacher := signIn(t, srv, roleTeacher)
	student := signIn(t, srv, roleStudent)
	teacherEvent := openUpdates(t, teacher, "/api/classroom/updates")
	studentEvent := openUpdates(t, student, "/api/classroom/updates")
	both := func() {
		t.Helper()
		teacherEvent()
		studentEvent()
	}
	assignment := map[string]any{"title": "Практика", "module": "Тоны", "description": "Запишите слоги.", "dueAt": "2030-04-01T13:00:00Z", "maxScore": 10}
	id := readID(t, teacher.json("POST", "/api/assignments", assignment, 201)).String()
	both()
	assignment["title"] = "Практика 2"
	teacher.json("PUT", "/api/assignments/"+id, assignment, 200)
	both()
	submission := readID(t, student.upload("/api/assignments/"+id+"/submit", "answer.txt", "Ответ", map[string]string{"fileName": "answer.txt"}, 201)).String()
	both()
	teacher.json("POST", "/api/submissions/"+submission+"/grade", map[string]any{"score": 8}, 200)
	both()
	teacher.request("DELETE", "/api/assignments/"+id, "", nil, nil, 200)
	both()
}
