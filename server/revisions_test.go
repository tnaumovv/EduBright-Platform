package main

import (
	"path/filepath"
	"strconv"
	"testing"
)

func TestReturnedSubmissionAndVersionHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "course.sqlite")
	srv := startTestServer(t, path, t.TempDir())
	student, teacher := signIn(t, srv, roleStudent), signIn(t, srv, roleTeacher)
	submit := "/api/assignments/1/submit"
	id := readID(t, student.upload(submit, "old.txt", "first answer", map[string]string{"comment": "original note"}, 201))
	base := "/api/submissions/" + id.String()
	reason := map[string]any{"feedback": "Исправьте второй тон.", "version": 1}
	student.json("POST", base+"/return", reason, 403)
	teacher.json("POST", base+"/return", map[string]any{"feedback": " "}, 400)
	teacher.json("POST", base+"/return", reason, 200)
	teacher.json("POST", base+"/return", reason, 409)
	teacher.json("POST", base+"/grade", map[string]any{"score": 100, "version": 1}, 409)
	current := func() submission {
		t.Helper()
		state := readJSON[classroomState](t, student.request("GET", "/api/classroom", "", nil, nil, 200))
		for _, task := range state.Assignments {
			if task.ID == 1 && task.Submission != nil {
				return *task.Submission
			}
		}
		t.Fatal("work missing")
		return submission{}
	}
	work := current()
	if !work.Returned || work.Score != nil || work.FeedbackRead || *work.Feedback != "Исправьте второй тон." {
		t.Fatalf("unexpected return: %+v", work)
	}
	student.json("PUT", base+"/feedback-read", map[string]any{"gradedAt": *work.GradedAt}, 200)
	if !current().FeedbackRead {
		t.Fatal("return not marked as read")
	}
	fields := map[string]string{"version": "1", "returnedAt": *work.GradedAt}
	student.upload(submit, "new.txt", "corrected", nil, 409)
	student.upload(submit, "new.txt", "corrected", fields, 201)
	student.upload(submit, "new.txt", "corrected", fields, 409)
	teacher.json("POST", base+"/grade", map[string]any{"score": 90, "version": 1}, 409)
	teacher.json("POST", base+"/grade", map[string]any{"score": 90, "version": 2}, 200)
	student.server = startTestServer(t, path, t.TempDir())
	work = current()
	if work.Returned || *work.Score != 90 || len(work.History) != 1 || work.History[0].Comment != "original note" || *work.History[0].Feedback != "Исправьте второй тон." {
		t.Fatalf("wrong versions: %+v", work)
	}
	archived := base + "/file?history=" + strconv.FormatInt(work.History[0].ID, 10)
	if readBody(t, student.request("GET", archived, "", nil, nil, 200)) != "first answer" || readBody(t, teacher.request("GET", base+"/file", "", nil, nil, 200)) != "corrected" {
		t.Fatal("incorrect version contents")
	}
	teacher.request("GET", "/api/submissions/999/file?history="+strconv.FormatInt(work.History[0].ID, 10), "", nil, nil, 404)
}
