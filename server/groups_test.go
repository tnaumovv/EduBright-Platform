package main

import (
	"fmt"
	"testing"
)

func TestPublicationsFollowCurrentGroupMembership(t *testing.T) {
	srv := testServer(t)
	guest := browser{t: t, server: srv}
	register := func(role, email, code string) browser {
		res := guest.json("POST", "/api/register", map[string]string{"role": role, "email": email, "firstName": "Имя", "lastName": "Фамилия", "password": "study-password", "code": code}, 200)
		return browser{t: t, server: srv, cookie: res.Cookies()[0]}
	}
	state := func(b browser) classroomState {
		return readJSON[classroomState](t, b.request("GET", "/api/classroom", "", nil, nil, 200))
	}
	teacher := register("teacher", "test@example.test", "")
	code := state(teacher).User.InviteCode
	pupils := make([]browser, 8)
	ids := make([]int64, 8)
	for i := range pupils {
		pupils[i] = register("student", fmt.Sprintf("p%d@example.test", i), code)
		ids[i] = state(pupils[i]).User.ID
	}
	createGroup := func(name string, members []int64) int64 {
		return readJSON[struct{ ID int64 }](t, teacher.json("POST", "/api/groups", map[string]any{"name": name, "members": members}, 200)).ID
	}
	first := createGroup("201", ids[:5])
	second := createGroup("202", ids[5:6])
	lesson := map[string]any{"title": "Урок для 201 и 202", "duration": 45, "platform": "zoom", "startsAt": "2030-12-02T14:00:00Z", "url": "https://zoom.us/j/12345678901", "audience": recipients{Groups: []int64{first, second}}}
	teacher.json("POST", "/api/lessons", lesson, 201)
	task := map[string]any{"title": "Практика", "module": "Тоны", "description": "Запишите слоги", "dueAt": "2030-12-10T10:00:00Z", "maxScore": 100, "audience": recipients{Students: ids[6:7]}}
	taskID := readID(t, teacher.json("POST", "/api/assignments", task, 201))
	fileID := readID(t, teacher.upload("/api/materials", "words.txt", "слова", map[string]string{"title": "Слова", "audience": fmt.Sprintf(`{"groups":[%d],"students":[%d]}`, first, ids[6])}, 201))
	filePath := "/api/materials/" + fileID.String() + "/file"
	for i, pupil := range pupils {
		course := state(pupil)
		if (len(course.Lessons) == 1) != (i <= 5) || (len(course.Assignments) == 1) != (i == 6) || (len(course.Materials) == 1) != (i < 5 || i == 6) {
			t.Fatalf("wrong recipients for pupil %d", i)
		}
	}
	pupils[6].upload("/api/assignments/"+taskID.String()+"/submit", "work.txt", "ответ", nil, 201)
	pupils[5].upload("/api/assignments/"+taskID.String()+"/submit", "work.txt", "ответ", nil, 404)
	teacher.json("PUT", fmt.Sprintf("/api/groups/%d", first), map[string]any{"name": "201", "baseMembers": ids[:5], "members": append(append([]int64{}, ids[1:5]...), ids[7])}, 200)
	if course := state(pupils[0]); len(course.Lessons) != 0 || len(course.Materials) != 0 || course.Enrollment.Mode != "individual" {
		t.Fatal("former group member still sees group content")
	}
	if course := state(pupils[7]); len(course.Lessons) != 1 || len(course.Materials) != 1 || course.Enrollment.GroupName != "201" {
		t.Fatal("new member did not inherit publications")
	}
	pupils[0].request("GET", filePath, "", nil, nil, 404)
	pupils[7].request("GET", filePath, "", nil, nil, 200)
}
