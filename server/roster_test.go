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

func TestGroupInvitationCorrectionAndArchive(t *testing.T) {
	srv := testServer(t)
	guest := browser{t: t, server: srv}
	teacher := courseAccount(guest, roleTeacher, "teacher@example.test", "")
	other := courseAccount(guest, roleTeacher, "other@example.test", "")
	group := readID(t, teacher.json("POST", "/api/groups", map[string]any{"name": "Evening", "members": []int{}}, 200))
	groupCode := courseClassroom(teacher).Groups[0].InviteCode
	if groupCode == "" {
		t.Fatal("group invitation missing")
	}
	course := readID(t, teacher.json("POST", "/api/courses", map[string]any{"name": "HSK 2", "groups": []any{group}, "students": []int{}}, 201))
	pupil := courseAccount(guest, roleStudent, "correct@example.test", groupCode)
	state := courseClassroom(pupil)
	if len(state.Courses) != 1 || len(state.Enrollment.Groups) != 1 || state.Enrollment.GroupName != "Evening" {
		t.Fatalf("invitation did not assign course and group: %+v", state.Enrollment)
	}
	namePath := fmt.Sprintf("/api/students/%d/name", state.User.ID)
	name := map[string]any{"firstName": "Алия", "lastName": "Ким", "email": "tampered@example.test", "role": "teacher"}
	other.json("PUT", namePath, name, 404)
	pupil.json("PUT", namePath, name, 403)
	teacher.json("PUT", namePath, name, 200)
	corrected := courseClassroom(pupil)
	if corrected.User.Name != "Алия Ким" || corrected.User.Initials != "АК" || corrected.User.Role != roleStudent || corrected.Enrollment.Email != "correct@example.test" {
		t.Fatalf("unsafe correction: %+v", corrected.User)
	}
	task := readID(t, teacher.json("POST", "/api/assignments", map[string]any{"title": "Work", "module": "HSK", "description": "submit", "dueAt": "2030-12-10T10:00:00Z", "maxScore": 10, "audience": map[string]any{"groups": []any{group}}}, 201))
	work := readID(t, pupil.upload("/api/assignments/"+task.String()+"/submit", "work.txt", "hello", nil, 201))
	teacher.json("POST", "/api/submissions/"+work.String()+"/grade", map[string]any{"score": 8, "feedback": "Good"}, 200)
	archivePath := "/api/groups/" + group.String() + "/archive"
	other.json("POST", archivePath, map[string]any{}, 404)
	pupil.json("POST", archivePath, map[string]any{}, 403)
	teacher.json("POST", archivePath, map[string]any{}, 200)
	teacher.json("POST", archivePath, map[string]any{}, 200)
	guest.json("POST", "/api/register", map[string]any{"role": roleStudent, "email": "late@example.test", "firstName": "Late", "lastName": "Student", "password": "study-password", "code": groupCode}, 400)
	after := courseClassroom(teacher)
	if len(after.ArchivedGroups) != 1 || after.ArchivedGroups[0].Name != "Evening" || len(after.Groups) != 0 || string(after.Courses[0].Groups) != "[]" || len(after.Submissions) != 1 || after.Submissions[0].Score == nil || *after.Submissions[0].Score != 8 {
		t.Fatalf("group archive lost history or left active links: %+v", after.Submissions)
	}
	if after := courseClassroom(pupil); len(after.Courses) != 0 || len(after.Enrollment.Groups) != 0 {
		t.Fatal("student kept archived membership")
	}
	teacher.json("PUT", "/api/groups/"+group.String(), map[string]any{"name": "Stale", "members": []int{}}, 404)
	teacher.json("PUT", fmt.Sprintf("/api/students/%d/groups", state.User.ID), map[string]any{"groups": []any{group}}, 400)
	teacher.json("PUT", "/api/courses/"+course.String(), map[string]any{"name": "HSK", "groups": []any{group}, "students": []int{}}, 400)
	teacher.json("PUT", "/api/courses/"+course.String(), map[string]any{"name": "HSK", "groups": []int{}, "students": []int64{state.User.ID}}, 200)
	if len(courseClassroom(pupil).Courses) != 1 {
		t.Fatal("direct enrollment failed")
	}
	courseArchive := "/api/courses/" + course.String() + "/archive"
	other.json("POST", courseArchive, map[string]any{}, 404)
	teacher.json("POST", courseArchive, map[string]any{}, 200)
	if len(courseClassroom(pupil).Courses) != 0 || len(courseClassroom(teacher).Courses) != 0 {
		t.Fatal("archived course is active")
	}
	if len(courseClassroom(teacher).ArchivedCourses) != 1 {
		t.Fatal("archived course missing from archive")
	}
	teacher.json("PUT", fmt.Sprintf("/api/students/%d/groups", state.User.ID), map[string]any{"groups": []int{}}, 200)
	other.json("POST", "/api/groups/"+group.String()+"/restore", map[string]any{}, 404)
	teacher.json("POST", "/api/groups/"+group.String()+"/restore", map[string]any{}, 200)
	restored := courseClassroom(teacher)
	if len(restored.ArchivedGroups) != 0 || restored.Groups[0].InviteCode == groupCode || len(restored.Groups[0].Members) != 1 {
		t.Fatalf("group restoration lost roster or reused invalid invitation: %+v", restored.Groups)
	}
	if len(courseClassroom(pupil).Courses) != 0 {
		t.Fatal("restoring group reactivated archived course")
	}
	teacher.json("POST", "/api/courses/"+course.String()+"/restore", map[string]any{}, 200)
	restored = courseClassroom(teacher)
	if len(restored.ArchivedCourses) != 0 || string(restored.Courses[0].Groups) != "["+group.String()+"]" || string(restored.Courses[0].Students) != fmt.Sprintf("[%d]", state.User.ID) {
		t.Fatalf("course restoration lost links: %+v", restored.Courses)
	}
	if len(courseClassroom(pupil).Courses) != 1 {
		t.Fatal("restoring course did not restore access")
	}
}

func TestStaleStudentAndCourseRosters(t *testing.T) {
	srv := testServer(t)
	teacher := signIn(t, srv, roleTeacher)
	student := signIn(t, srv, roleStudent)
	id := courseClassroom(student).User.ID
	first := courseClassroom(teacher).Groups[0].ID
	second := readID(t, teacher.json("POST", "/api/groups", map[string]any{"name": "Second", "members": []int{}}, 200))
	teacher.json("PUT", fmt.Sprintf("/api/groups/%d", first), map[string]any{"name": "First", "baseMembers": []int64{id}, "members": []int{}}, 200)
	studentPath := fmt.Sprintf("/api/students/%d/groups", id)
	teacher.json("PUT", studentPath, map[string]any{"baseGroups": []int64{first}, "groups": []any{first, second}}, 409)
	if len(courseClassroom(student).Enrollment.Groups) != 0 {
		t.Fatal("stale profile restored a group")
	}
	teacher.json("PUT", studentPath, map[string]any{"baseGroups": []int{}, "groups": []any{second}}, 200)
	course := readID(t, teacher.json("POST", "/api/courses", map[string]any{"name": "One", "groups": []int64{first}, "students": []int64{id}}, 201))
	path := "/api/courses/" + course.String()
	teacher.json("PUT", path, map[string]any{"name": "One", "baseGroups": []int64{first}, "groups": []int{}, "baseStudents": []int64{id}, "students": []int{}}, 200)
	teacher.json("PUT", path, map[string]any{"name": "Renamed"}, 200)
	teacher.json("PUT", path, map[string]any{"name": "Stale", "baseGroups": []int64{first}, "groups": []any{first, second}}, 409)
	teacher.json("PUT", path, map[string]any{"name": "Stale", "baseGroups": []int{}, "groups": []any{second}, "baseStudents": []int64{id}, "students": []int64{id, 88}}, 409)
	got := courseClassroom(teacher).Courses[0]
	if got.Name != "Renamed" || string(got.Groups) != "[]" || string(got.Students) != "[]" {
		t.Fatalf("stale course save changed links: %+v", got)
	}
	teacher.json("PUT", path, map[string]any{"name": "Renamed", "baseGroups": []int{}, "groups": []any{second}}, 200)
	if len(courseClassroom(student).Courses) != 1 {
		t.Fatal("updated selection wasn't applied")
	}
}
