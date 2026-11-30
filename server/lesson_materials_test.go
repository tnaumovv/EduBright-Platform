package main

import (
	"path/filepath"
	"slices"
	"testing"
)

func TestPreparationFilesAreAtomicAndSurviveRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "course.sqlite")
	srv := startTestServer(t, path, t.TempDir())
	teacher := signIn(t, srv, roleTeacher)
	student := signIn(t, srv, roleStudent)
	endpoint := "/api/lessons/1/materials"
	update := func(ids ...int) map[string]any { return map[string]any{"materialIds": ids} }
	student.json("PUT", endpoint, update(2), 403)
	teacher.json("PUT", endpoint, update(2), 200)
	teacher.json("PUT", endpoint, update(1, 9999), 400)
	check := func(want []int64) {
		t.Helper()
		state := readJSON[classroomState](t, teacher.request("GET", "/api/classroom", "", nil, nil, 200))
		for _, lesson := range state.Lessons {
			if lesson.ID == 1 && slices.Equal(lesson.MaterialIDs, want) {
				return
			}
		}
		t.Fatalf("lesson preparation does not match %v", want)
	}
	check([]int64{2})
	teacher.json("PUT", endpoint, map[string]any{"materialIds": []int{}}, 200)
	teacher.server = startTestServer(t, path, t.TempDir())
	check(nil)
}
