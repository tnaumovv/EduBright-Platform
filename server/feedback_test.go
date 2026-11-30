package main

import (
	"fmt"
	"testing"
)

func TestToneLessonPlaybackAndFeedbackReceipt(t *testing.T) {
	server := testServer(t)
	student := signIn(t, server, roleStudent)
	teacher := signIn(t, server, roleTeacher)
	state := func() classroomState {
		return readJSON[classroomState](t, student.request("GET", "/api/classroom", "", nil, nil, 200))
	}
	var assignmentID int64
	for _, lesson := range state().Lessons {
		if lesson.Title == "Пиньинь и четыре тона" && lesson.AssignmentID != nil {
			assignmentID = *lesson.AssignmentID
		}
	}
	if assignmentID == 0 {
		t.Fatal("tone lesson missing homework")
	}
	id := readID(t, student.upload(fmt.Sprintf("/api/assignments/%d/submit", assignmentID), "tones.wav", "RIFFtestaudio", nil, 201))
	path := "/api/submissions/" + id.String()
	audio := teacher.request("GET", path+"/file?play=1", "", nil, map[string]string{"Range": "bytes=0-3"}, 206)
	if audio.Header.Get("Content-Type") != "audio/wav" || readBody(t, audio) != "RIFF" {
		t.Fatal("incorrect playback range")
	}
	teacher.json("POST", path+"/grade", map[string]any{"score": 90, "feedback": "Хорошо"}, 200)
	current := func() submission {
		for _, task := range state().Assignments {
			if task.ID == assignmentID && task.Submission != nil {
				return *task.Submission
			}
		}
		t.Fatal("submission missing")
		return submission{}
	}
	work := current()
	if work.FeedbackRead || work.GradedAt == nil {
		t.Fatal("expected new feedback")
	}
	student.json("PUT", path+"/feedback-read", map[string]any{"gradedAt": "old revision"}, 200)
	if current().FeedbackRead {
		t.Fatal("stale receipt acknowledged current feedback")
	}
	student.json("PUT", path+"/feedback-read", map[string]any{"gradedAt": *work.GradedAt}, 200)
	if !current().FeedbackRead {
		t.Fatal("missing read receipt")
	}
}
