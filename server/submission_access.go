package main

// A student's submitted work belongs to their learning history even after a transfer.
func submissionReadScope(u user) string {
	if u.Role == roleTeacher {
		return "s.assignment_id IN (SELECT id FROM assignments WHERE teacher_id=?)"
	}
	return "s.student_id=?"
}
