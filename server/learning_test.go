package main

import (
	"net/http"
	"slices"
	"strings"
	"testing"
)

func TestEnrollmentBelongsToStudentAndRequiresTeacher(t *testing.T) {
	server := testServer(t)
	teacher := signIn(t, server, roleTeacher)
	student := signIn(t, server, roleStudent)
	get := func() enrollment {
		return readJSON[classroomState](t, student.request("GET", "/api/classroom", "", nil, nil, 200)).Enrollment
	}
	original := get()
	if original.Mode != "group" || original.GroupName == "" || original.StudentID == 0 {
		t.Fatalf("missing initial enrollment: %+v", original)
	}
	individual := map[string]any{"mode": "individual", "studentId": original.StudentID}
	student.json("PUT", "/api/enrollment", individual, 403)
	teacher.json("PUT", "/api/enrollment", individual, 200)
	if next := get(); next.Mode != "individual" || next.GroupName != "" {
		t.Fatalf("invalid individual enrollment: %+v", next)
	}
	teacher.json("PUT", "/api/enrollment", map[string]any{"studentId": original.StudentID, "mode": "group", "groupName": " "}, 400)
	teacher.json("PUT", "/api/enrollment", map[string]any{"studentId": original.StudentID, "mode": "group", "groupName": "HSK 1 — вечер"}, 200)
	if next := get(); next.GroupName != "HSK 1 — вечер" {
		t.Fatal(next)
	}
}

func TestReaderSegmentsKeepOriginalTextAndFindWords(t *testing.T) {
	student := signIn(t, testServer(t), roleStudent)
	text := "我有一个朋友。我们一起去学校。\n\n  Hello！🌱"
	segments := readJSON[[]string](t, student.json(http.MethodPost, "/api/reader/segment", map[string]string{"text": text}, 200))
	if strings.Join(segments, "") != text || !slices.Contains(segments, "朋友") || !slices.Contains(segments, "学校") || slices.Contains(segments, "我有") {
		t.Fatalf("incorrect segmentation: %v", segments)
	}
	student.request("GET", "/api/pronunciation?word=123", "", nil, nil, 400)
}

func TestStudentSeesCurrentTeacherProfileName(t *testing.T) {
	server := testServer(t)
	student := signIn(t, server, roleStudent)
	teacher := signIn(t, server, roleTeacher)
	teacher.json("PUT", "/api/profile", map[string]string{"firstName": "Айжан", "lastName": "Ли"}, 200)
	classroom := readJSON[classroomState](t, student.request("GET", "/api/classroom", "", nil, nil, 200))
	if classroom.Enrollment.TeacherName != "Айжан Ли" {
		t.Fatalf("unexpected teacher name: %q", classroom.Enrollment.TeacherName)
	}
}
