package main

import (
	"bytes"
	"encoding/base64"
	"image/jpeg"
	"net/http"
	"strings"
	"unicode/utf8"
)

func validAvatar(url string) bool {
	encoded, ok := strings.CutPrefix(url, "data:image/jpeg;base64,")
	if !ok {
		return false
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return false
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width != cfg.Height || cfg.Width > 256 {
		return false
	}
	_, err = jpeg.Decode(bytes.NewReader(data))
	return err == nil
}

func (a *app) updateProfile(w http.ResponseWriter, r apiRequest) error {
	first, err := textField(r.fields["firstName"], "Имя", 60, false)
	if err != nil {
		return err
	}
	last, err := textField(r.fields["lastName"], "Фамилия", 60, false)
	if err != nil {
		return err
	}
	var avatar any
	if value, present := r.fields["avatar"]; present {
		url, ok := value.(string)
		if !ok || (url != "" && !validAvatar(url)) {
			return apiError{400, "Не удалось прочитать фото. Выберите другое изображение."}
		}
		avatar = url
	}
	initial, _ := utf8.DecodeRuneInString(first)
	second, _ := utf8.DecodeRuneInString(last)
	initials := strings.ToUpper(string([]rune{initial, second}))
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = tx.ExecContext(r.Context(), "UPDATE users SET name=?, initials=? WHERE id=?", first+" "+last, initials, r.user.ID); err != nil {
		return err
	}
	if _, err = tx.ExecContext(r.Context(), "UPDATE profiles SET first_name=?,last_name=?,avatar=COALESCE(?,avatar) WHERE user_id=?", first, last, avatar, r.user.ID); err != nil {
		return err
	}
	if err = tx.Commit(); err != nil {
		return err
	}
	writeID(w, http.StatusOK, r.user.ID)
	return nil
}
