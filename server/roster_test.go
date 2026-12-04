package main

import (
	"fmt"
	"testing"
)

func TestStaleGroupEditsPreserveRemovals(t *testing.T) {
	srv := testServer(t)
	teacher := signIn(t, srv, roleTeacher)
	student := signIn(t, srv, roleStudent)
	state := courseClassroom(teacher)
	g := state.Groups[0]
	path := fmt.Sprintf("/api/groups/%d", g.ID)
	id := courseClassroom(student).User.ID
	teacher.json("PUT", fmt.Sprintf("/api/students/%d/groups", id), map[string]any{"groups": []int{}}, 200)
	teacher.json("PUT", path, map[string]any{"name": "Renamed", "topic": "Updated"}, 200)
	teacher.json("PUT", path, map[string]any{"name": "Old client", "members": g.Members}, 409)
	teacher.json("PUT", path, map[string]any{"name": "Stale", "baseMembers": g.Members, "members": []int64{id, 7}}, 409)
	current := courseClassroom(teacher).Groups[0]
	if current.Name != "Renamed" || current.Topic != "Updated" || len(current.Members) != 0 {
		t.Fatalf("stale write changed group: %+v", current)
	}
	teacher.json("PUT", path, map[string]any{"name": "Renamed", "baseMembers": []int{}, "members": []int64{id}}, 200)
	if len(courseClassroom(student).Enrollment.Groups) != 1 {
		t.Fatal("fresh edit did not add student")
	}
}
