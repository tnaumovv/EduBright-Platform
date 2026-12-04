package main

import "database/sql"

func initPublications(tx *sql.Tx) error {
	var installed bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM pragma_table_info('assignments') WHERE name='archived')").Scan(&installed); err != nil || installed {
		return err
	}
	_, err := tx.Exec(`
 ALTER TABLE assignments ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE materials ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE lessons ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE assignments ADD COLUMN strict_deadline INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE assignments ADD COLUMN allow_recording INTEGER NOT NULL DEFAULT 0;
 UPDATE assignments SET allow_recording=1 WHERE id IN (SELECT assignment_id FROM lesson_tasks);
 ALTER TABLE submissions ADD COLUMN late INTEGER NOT NULL DEFAULT 0;
 ALTER TABLE submission_history ADD COLUMN late INTEGER NOT NULL DEFAULT 0;
 UPDATE submissions SET late=submitted_at>(SELECT due_at FROM assignments WHERE id=assignment_id);
 UPDATE submission_history SET late=submitted_at>(SELECT a.due_at FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.id=submission_history.submission_id);
 DROP TRIGGER archive_submission;
 CREATE TRIGGER archive_submission BEFORE UPDATE OF file ON submissions BEGIN
 INSERT INTO submission_history(submission_id,file_name,file,comment,submitted_at,feedback,reviewed_at,late)
 VALUES(OLD.id,OLD.file_name,OLD.file,OLD.comment,OLD.submitted_at,OLD.feedback,OLD.graded_at,OLD.late);
 END;`)
	return err
}
