package main

import "testing"

func TestRegisteredTeachersAndTheirStudents(t *testing.T) {
	srv := testServer(t)
	guest := browser{t: t, server: srv}
	register := func(email, role, first, code string) browser {
		res := guest.json("POST", "/api/register", map[string]string{"role": role, "email": email, "password": "study-password", "firstName": first, "lastName": "Ли", "code": code}, 200)
		return browser{t: t, server: srv, cookie: res.Cookies()[0]}
	}
	classroom := func(b browser) classroomState {
		return readJSON[classroomState](t, b.request("GET", "/api/classroom", "", nil, nil, 200))
	}
	a := register("a@example.test", "teacher", "Мэй", "")
	b := register("b@example.test", "teacher", "Саша", "")
	aCode, bCode := classroom(a).User.InviteCode, classroom(b).User.InviteCode
	if aCode == "" || bCode == "" || aCode == bCode {
		t.Fatal("missing distinct invitations")
	}
	pupilA := register("student-a@example.test", "student", "Мария", aCode)
	pupilB := register("student-b@example.test", "student", "Сергей", bCode)
	lesson := map[string]any{"title": "Тоны", "duration": 45, "platform": "zoom", "startsAt": "2030-12-02T14:00:00Z", "url": "https://zoom.us/j/12345678901"}
	a.json("POST", "/api/lessons", lesson, 201)
	if own := classroom(pupilA); len(own.Lessons) != 1 || own.Enrollment.TeacherName != "Мэй Ли" || own.User.InviteCode != "" {
		t.Fatalf("incorrect course for first student: %+v", own.Enrollment)
	}
	if other := classroom(pupilB); len(other.Lessons) != 0 || other.Enrollment.TeacherName != "Саша Ли" {
		t.Fatalf("incorrect course for second student: %+v", other.Enrollment)
	}
	a.json("PUT", "/api/profile", map[string]string{"firstName": "Анна", "lastName": "Чэнь"}, 200)
	if classroom(pupilA).Enrollment.TeacherName != "Анна Чэнь" || classroom(pupilB).Enrollment.TeacherName != "Саша Ли" {
		t.Fatal("profile update not scoped to teacher")
	}
	a.json("POST", "/api/logout", map[string]string{}, 200)
	a.request("GET", "/api/classroom", "", nil, nil, 401)
	res := guest.json("POST", "/api/login", map[string]string{"email": "A@example.test", "password": "study-password"}, 200)
	a.cookie = res.Cookies()[0]
	if after := classroom(a); after.User.InviteCode != aCode || len(after.Lessons) != 1 {
		t.Fatal("login did not restore course")
	}
	guest.json("POST", "/api/register", map[string]string{"role": "student", "email": "third@example.test", "password": "study-password", "firstName": "Имя", "lastName": "Фамилия", "code": "INVALID"}, 400)
	guest.json("POST", "/api/register", map[string]string{"role": "teacher", "email": "A@example.test", "password": "study-password", "firstName": "Имя", "lastName": "Фамилия"}, 409)
}
