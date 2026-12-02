package main

import (
	"context"
	"database/sql"
	"fmt"
)

// Keep all legacy IDs and course rows. The original demo teacher is user 2.
func migrateAccounts(db *sql.DB) error {
	ctx := context.Background()
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()
	if _, err = conn.ExecContext(ctx, "PRAGMA foreign_keys=OFF"); err != nil {
		return err
	}
	defer conn.ExecContext(ctx, "PRAGMA foreign_keys=ON")
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var installed bool
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name='accounts' AND type='table')").Scan(&installed); err != nil || installed {
		return err
	}
	_, err = tx.Exec(`
CREATE TABLE classroom_users (
 id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('student','teacher')),
 name TEXT NOT NULL, initials TEXT NOT NULL);
INSERT INTO classroom_users SELECT id,role,name,initials FROM users;
DROP TABLE users;
ALTER TABLE classroom_users RENAME TO users;
CREATE TABLE accounts (
 user_id INTEGER PRIMARY KEY REFERENCES users(id), email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 salt BLOB NOT NULL, password_hash BLOB NOT NULL, invite_code TEXT UNIQUE);
`)
	if err != nil {
		return err
	}
	for _, table := range []string{"enrollments", "lessons", "assignments", "materials"} {
		if _, err = tx.Exec("ALTER TABLE " + table + " ADD COLUMN teacher_id INTEGER NOT NULL DEFAULT 2 REFERENCES users(id)"); err != nil {
			return err
		}
		if _, err = tx.Exec("CREATE INDEX " + table + "_teacher ON " + table + "(teacher_id)"); err != nil {
			return err
		}
	}
	var broken bool
	if err = tx.QueryRow("SELECT EXISTS(SELECT 1 FROM pragma_foreign_key_check)").Scan(&broken); err != nil {
		return err
	}
	if broken {
		return fmt.Errorf("account migration: broken foreign key")
	}
	return tx.Commit()
}
