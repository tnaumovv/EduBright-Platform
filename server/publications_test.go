package main

import (
	"database/sql"
	"fmt"
	"path/filepath"
	"testing"
	"time"
)

func TestEditingAndWithdrawingHomeworkPreservesGradesAndLateVersions(t *testing.T) {
	srv := testServer(t)
	teacher, student := signIn(t, srv, roleTeacher), signIn(t, srv, roleStudent)
	past := time.Now().UTC().Add(-time.Hour).Format(isoDate)
	future := time.Now().UTC().Add(time.Hour).Format(isoDate)
	fields := map[string]any{"title": "Говорение", "module": "HSK", "description": "Запишите ответ", "dueAt": past, "maxScore": 10, "allowRecording": true, "strictDeadline": true}
	id := readID(t, teacher.json("POST", "/api/assignments", fields, 201))
	task := "/api/assignments/" + id.String()
	idNum, _ := id.Int64()
	find := func(b browser) assignment {
		t.Helper()
		room := readJSON[classroomState](t, b.request("GET", "/api/classroom", "", nil, nil, 200))
		for _, item := range room.Assignments {
			if item.ID == idNum {
				return item
			}
		}
		t.Fatalf("assignment %s missing", id)
		return assignment{}
	}

	before := find(student)
	if !before.AllowRecording || !before.StrictDeadline {
		t.Fatal("publication settings missing")
	}
	student.upload(task+"/submit", "answer.webm", "audio", nil, 409)
	delete(fields, "allowRecording")
	fields["strictDeadline"] = false
	teacher.json("PUT", task, fields, 200)
	workID := readID(t, student.upload(task+"/submit", "answer.webm", "audio", nil, 201))
	if work := find(student).Submission; work == nil || !work.Late {
		t.Fatal("late submission missing")
	}

	fields["dueAt"] = future
	teacher.json("PUT", task, fields, 200)
	if !find(student).Submission.Late {
		t.Fatal("editing deadline rewrote submitted work")
	}
	student.upload(task+"/submit", "second.wav", "recording", map[string]string{"version": "1"}, 201)
	work := find(student).Submission
	if work.Late || len(work.History) != 1 || !work.History[0].Late {
		t.Fatal("replacement lost historical late status")
	}
	teacher.json("POST", "/api/submissions/"+workID.String()+"/grade", map[string]any{"score": 8, "version": 2}, 200)
	fields["maxScore"] = 9
	teacher.json("PUT", task, fields, 409)
	student.request("DELETE", task, "", nil, nil, 403)
	teacher.request("DELETE", task, "", nil, nil, 200)
	after := find(student)
	if !after.HistoryOnly || !after.Archived || *after.Submission.Score != 8 || after.MaxScore != 10 {
		t.Fatalf("incorrect archive: %+v", after)
	}
	student.upload(task+"/submit", "third.wav", "third", nil, 404)
	if got := readBody(t, student.request("GET", fmt.Sprintf("/api/submissions/%s/file?history=%d", workID, work.History[0].ID), "", nil, nil, 200)); got != "audio" {
		t.Fatal("wrong archive file")
	}
}

func TestMaterialAndLessonWithdrawal(t *testing.T) {
	srv := testServer(t)
	teacher, student := signIn(t, srv, roleTeacher), signIn(t, srv, roleStudent)
	original := readBody(t, student.request("GET", "/api/materials/1/file", "", nil, nil, 200))
	teacher.json("PUT", "/api/materials/1", map[string]any{"title": "Первая версия", "description": "Описание"}, 200)
	if got := readBody(t, student.request("GET", "/api/materials/1/file", "", nil, nil, 200)); got != original {
		t.Fatal("metadata edit replaced the file")
	}
	teacher.request("DELETE", "/api/materials/1", "", nil, nil, 200)
	student.request("GET", "/api/materials/1/file", "", nil, nil, 404)
	teacher.request("DELETE", "/api/lessons/1", "", nil, nil, 200)
	room := readJSON[classroomState](t, student.request("GET", "/api/classroom", "", nil, nil, 200))
	for _, item := range room.Materials {
		if item.ID == 1 {
			t.Fatal("withdrawn material visible")
		}
	}
	for _, item := range room.Lessons {
		if item.ID == 1 {
			t.Fatal("cancelled lesson visible")
		}
	}
	teacher.json("PUT", "/api/lessons/1/materials", map[string]any{"materialIds": []int{2}}, 404)
}

func TestMigrateExistingPublicationAndRevisionHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.sqlite")
	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(schema); err != nil {
		t.Fatal(err)
	}
	if err = migrateAccounts(db); err != nil {
		t.Fatal(err)
	}
	tx, err := db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if err = insertDemoCourse(tx, func(int, int) string { return "2020-04-15T13:00:00.000Z" }); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(`INSERT INTO lesson_tasks VALUES (1,1);
	UPDATE submissions SET file=x'6162', submitted_at='2020-04-16T08:00:00.000Z' WHERE assignment_id=3`); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	server := startTestServer(t, path, t.TempDir())
	student := signIn(t, server, roleStudent)
	room := readJSON[classroomState](t, student.request("GET", "/api/classroom", "", nil, nil, 200))
	seen := 0
	for _, task := range room.Assignments {
		if task.StrictDeadline || task.Archived || task.AllowRecording != (task.ID == 1) {
			t.Fatalf("changed existing publication defaults: %+v", task)
		}
		if task.ID == 3 {
			work := task.Submission
			if work == nil || !work.Late || len(work.History) != 1 || work.History[0].Late {
				t.Fatalf("incorrect late backfill: %+v", work)
			}
			seen++
		}
	}
	if seen != 1 {
		t.Fatal("legacy submission missing")
	}
}

func TestCannotReturnWorkWhenSubmissionsAreClosed(t *testing.T) {
	server := testServer(t)
	teacher, student := signIn(t, server, roleTeacher), signIn(t, server, roleStudent)
	id := readID(t, student.upload("/api/assignments/1/submit", "work.txt", "answer", nil, 201))
	path := "/api/submissions/" + id.String()
	fields := map[string]any{"title": "HSK", "description": "练习", "module": "A1", "dueAt": time.Now().Add(-time.Hour).UTC().Format(isoDate), "maxScore": 100, "strictDeadline": true}
	teacher.json("PUT", "/api/assignments/1", fields, 200)
	teacher.json("POST", path+"/return", map[string]any{"feedback": "Исправьте тон"}, 409)
	teacher.request("DELETE", "/api/assignments/1", "", nil, nil, 200)
	teacher.json("POST", path+"/return", map[string]any{"feedback": "Исправьте тон"}, 409)
	teacher.json("POST", path+"/grade", map[string]any{"score": 70}, 200)
}

func TestEditCanKeepOnlyPreviouslyAssignedArchivedRecipients(t *testing.T) {
	server := testServer(t)
	teacher := signIn(t, server, roleTeacher)
	group := readID(t, teacher.json("POST", "/api/groups", map[string]any{"name": "Archive me", "members": []int{}}, 200))
	course := readID(t, teacher.json("POST", "/api/courses", map[string]any{"name": "Archive me", "groups": []int{}, "students": []int{}}, 201))
	audience := map[string]any{"groups": []any{group}, "courses": []any{course}}
	fields := map[string]any{"title": "Original", "module": "HSK", "description": "Practice", "dueAt": "2032-12-01T00:00:00Z", "maxScore": 20, "audience": audience}
	id := readID(t, teacher.json("POST", "/api/assignments", fields, 201))
	lessonFields := map[string]any{"title": "Lesson", "description": "Practice", "startsAt": "2032-12-01T00:00:00Z", "platform": "zoom", "url": "https://zoom.us/j/test", "duration": 30, "audience": audience}
	lesson := readID(t, teacher.json("POST", "/api/lessons", lessonFields, 201))
	teacher.json("PUT", "/api/materials/1", map[string]any{"title": "File", "audience": audience}, 200)
	teacher.json("POST", "/api/groups/"+group.String()+"/archive", map[string]any{}, 200)
	teacher.json("POST", "/api/courses/"+course.String()+"/archive", map[string]any{}, 200)
	fields["title"] = "Updated"
	teacher.json("PUT", "/api/assignments/"+id.String(), fields, 200)
	teacher.json("PUT", "/api/materials/1", map[string]any{"title": "Renamed file", "audience": audience}, 200)
	teacher.json("PUT", "/api/lessons/"+lesson.String(), lessonFields, 200)
	teacher.json("POST", "/api/assignments", fields, 400)
	teacher.json("PUT", "/api/materials/2", map[string]any{"title": "Unrelated file", "audience": audience}, 400)
	fields["audience"] = map[string]any{"groups": []any{group}, "students": []int{1}}
	teacher.json("PUT", "/api/assignments/"+id.String(), fields, 200)
	fields["audience"] = audience
	teacher.json("PUT", "/api/assignments/"+id.String(), fields, 400)
}
