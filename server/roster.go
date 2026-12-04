package main

import "database/sql"

func initRoster(tx *sql.Tx) error {
	var installed bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM pragma_table_info('course_groups') WHERE name='archived')").Scan(&installed); err != nil {
		return err
	}
	if !installed {
		_, err := tx.Exec(`
		ALTER TABLE course_groups ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
		ALTER TABLE courses ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
		ALTER TABLE course_groups ADD COLUMN invite_code TEXT;
		CREATE UNIQUE INDEX group_invite_codes ON course_groups(invite_code);
		UPDATE course_groups SET invite_code='G-' || hex(randomblob(10));
		CREATE TRIGGER group_invite_after_insert AFTER INSERT ON course_groups
		BEGIN UPDATE course_groups SET invite_code='G-' || hex(randomblob(10)) WHERE id=NEW.id; END;
		`)
		if err != nil {
			return err
		}
	}
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='view' AND name='active_group_members')").Scan(&installed); err != nil || installed {
		return err
	}
	_, err := tx.Exec(`
		CREATE VIEW active_group_members AS
			SELECT gm.group_id,gm.student_id FROM group_members gm JOIN course_groups g ON g.id=gm.group_id WHERE g.archived=0;
		DROP VIEW course_members;
		CREATE VIEW course_members AS
			SELECT cs.course_id,cs.student_id FROM course_students cs JOIN courses c ON c.id=cs.course_id WHERE c.archived=0
			UNION ALL
			SELECT l.course_id, gm.student_id FROM course_group_links l JOIN courses c ON c.id=l.course_id
				JOIN active_group_members gm ON gm.group_id=l.group_id WHERE c.archived=0;
	`)
	return err
}
