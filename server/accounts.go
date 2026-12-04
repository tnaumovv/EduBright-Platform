package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base32"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"unicode/utf8"
)

func credentials(fields map[string]any) (string, string, error) {
	raw, _ := fields["email"].(string)
	email := strings.ToLower(strings.TrimSpace(raw))
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || len(email) > 254 {
		return "", "", apiError{400, "Введите адрес электронной почты."}
	}
	password, _ := fields["password"].(string)
	if password == "" || len(password) > 512 {
		return "", "", apiError{400, "Введите пароль длиной до 512 байт."}
	}
	return email, password, nil
}

func passwordHash(password string, salt []byte) ([]byte, error) {
	return pbkdf2.Key(sha256.New, password, salt, 600000, 32)
}

func (a *app) register(w http.ResponseWriter, r apiRequest) error {
	email, password, err := credentials(r.fields)
	if err != nil {
		return err
	}
	if utf8.RuneCountInString(password) < 8 {
		return apiError{400, "Используйте минимум 8 символов в пароле."}
	}
	first, err := textField(r.fields["firstName"], "Имя", 60, false)
	if err != nil {
		return err
	}
	last, err := textField(r.fields["lastName"], "Фамилия", 60, false)
	if err != nil {
		return err
	}
	role, _ := r.fields["role"].(string)
	if role != roleTeacher && role != roleStudent {
		return apiError{400, "Выберите тип аккаунта."}
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	hash, err := passwordHash(password, salt)
	if err != nil {
		return err
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var teacherID int64
	var groupID int64
	var invite any
	if role == roleStudent {
		code, _ := r.fields["code"].(string)
		code = strings.ToUpper(strings.TrimSpace(code))
		err = tx.QueryRow(`SELECT user_id,0 FROM accounts WHERE invite_code=?
			UNION ALL SELECT g.teacher_id,g.id FROM course_groups g JOIN accounts a ON a.user_id=g.teacher_id
			WHERE g.archived=0 AND g.invite_code=?`, code, code).Scan(&teacherID, &groupID)
		if errors.Is(err, sql.ErrNoRows) {
			return apiError{400, "Проверьте код приглашения преподавателя."}
		}
		if err != nil {
			return err
		}
	} else {
		token := make([]byte, 10)
		rand.Read(token)
		invite = base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(token)
	}
	f, _ := utf8.DecodeRuneInString(first)
	l, _ := utf8.DecodeRuneInString(last)
	current := user{Role: role, Name: first + " " + last, Initials: strings.ToUpper(string([]rune{f, l})), Registered: true}
	res, err := tx.Exec("INSERT INTO users(role,name,initials) VALUES(?,?,?)", role, current.Name, current.Initials)
	if err != nil {
		return err
	}
	current.ID, err = res.LastInsertId()
	if err != nil {
		return err
	}
	res, err = tx.Exec("INSERT INTO accounts(user_id,email,salt,password_hash,invite_code) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING", current.ID, email, salt, hash, invite)
	if err != nil {
		return err
	}
	count, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		return apiError{409, "Этот адрес уже зарегистрирован. Войдите с паролем."}
	}
	if _, err = tx.Exec("INSERT INTO profiles(user_id,first_name,last_name) VALUES(?,?,?)", current.ID, first, last); err != nil {
		return err
	}
	if role == roleStudent {
		if _, err = tx.Exec("INSERT INTO enrollments(student_id,teacher_id,mode,group_name) VALUES(?,?,'individual','')", current.ID, teacherID); err != nil {
			return err
		}
	}
	if groupID != 0 {
		if _, err = tx.Exec("INSERT INTO group_members(group_id,student_id) VALUES(?,?)", groupID, current.ID); err != nil {
			return err
		}
	}
	if err = finishSession(w, r, tx, current); err != nil {
		return err
	}
	if teacherID != 0 {
		a.classroomChanges.notify(teacherID)
	}
	return nil
}

func (a *app) login(w http.ResponseWriter, r apiRequest) error {
	email, password, err := credentials(r.fields)
	if err != nil {
		return err
	}
	var current user
	salt := make([]byte, 16)
	var stored []byte
	err = a.db.QueryRowContext(r.Context(), `SELECT u.id,u.role,u.name,u.initials,a.salt,a.password_hash FROM accounts a JOIN users u ON u.id=a.user_id WHERE a.email=?`, email).Scan(&current.ID, &current.Role, &current.Name, &current.Initials, &salt, &stored)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	hash, err := passwordHash(password, salt)
	if err != nil {
		return err
	}
	if subtle.ConstantTimeCompare(hash, stored) != 1 {
		return apiError{401, "Неверная почта или пароль."}
	}
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	current.Registered = true
	return finishSession(w, r, tx, current)
}

func (a *app) logout(w http.ResponseWriter, r apiRequest) error {
	if _, err := a.db.ExecContext(r.Context(), "DELETE FROM sessions WHERE token=?", r.sessionHash); err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteLaxMode, Secure: r.TLS != nil})
	writeJSON(w, 200, true)
	return nil
}
