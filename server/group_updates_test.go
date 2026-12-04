package main

import (
	"bufio"
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
)

func TestStudentReceivesCommittedGroupChanges(t *testing.T) {
	srv := testServer(t)
	teacher := signIn(t, srv, roleTeacher)
	student := signIn(t, srv, roleStudent)
	before := courseClassroom(student).Enrollment
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/api/classroom/group-updates", nil)
	if err != nil {
		t.Fatal(err)
	}
	req.AddCookie(student.cookie)
	res, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK || res.Header.Get("Content-Type") != "text/event-stream" {
		t.Fatal("student did not establish an event stream", res.Status)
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
	next()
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
