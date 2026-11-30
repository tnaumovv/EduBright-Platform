package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
)

type wordDefinition struct {
	Word        string   `json:"word"`
	Pinyin      string   `json:"pinyin"`
	Translation string   `json:"translation"`
	Synonyms    []string `json:"synonyms"`
}

type vocabularyWord struct {
	wordDefinition
	Source  *wordSource `json:"source,omitempty"`
	Learned bool        `json:"learned"`
}

func readerDefinition(word string) wordDefinition {
	entry := lookupChinese(word)
	entry.Word = word
	if entry.Synonyms == nil {
		entry.Synonyms = []string{}
	}
	return entry
}

func (a *app) findWord(w http.ResponseWriter, r apiRequest) error {
	word, err := textField(r.URL.Query().Get("word"), "Слово", 100, false)
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, readerDefinition(word))
	return nil
}

func (a *app) vocabulary(w http.ResponseWriter, r apiRequest) error {
	rows, err := a.db.QueryContext(r.Context(), `
		SELECT word, pinyin, translation, synonyms, learned, `+sourceJSON+`
		FROM vocabulary v WHERE user_id = ? ORDER BY rowid DESC
	`, r.user.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	words := []vocabularyWord{}
	for rows.Next() {
		var entry vocabularyWord
		var synonyms string
		var source sql.NullString
		if err := rows.Scan(&entry.Word, &entry.Pinyin, &entry.Translation, &synonyms, &entry.Learned, &source); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(synonyms), &entry.Synonyms); err != nil {
			return err
		}
		if source.Valid {
			if err := json.Unmarshal([]byte(source.String), &entry.Source); err != nil {
				return err
			}
		}
		words = append(words, entry)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, words)
	return nil
}

func (a *app) saveWord(w http.ResponseWriter, r apiRequest) error {
	word, err := textField(r.fields["word"], "Слово", 100, false)
	if err != nil {
		return err
	}
	definition := readerDefinition(word)
	pinyin, err := textField(r.fields["pinyin"], "Пиньинь", 300, true)
	if err != nil {
		return err
	}
	if pinyin != "" {
		definition.Pinyin = pinyin
	}
	translation, err := textField(r.fields["translation"], "Перевод", 1200, true)
	if err != nil {
		return err
	}
	if translation != "" {
		definition.Translation = translation
	}
	hasSynonyms := false
	if raw, ok := r.fields["synonyms"]; ok {
		values, ok := raw.([]any)
		if !ok || len(values) > 20 {
			return apiError{http.StatusBadRequest, "Укажите до 20 синонимов."}
		}
		synonyms := []string{}
		for _, value := range values {
			synonym, err := textField(value, "Синоним", 200, false)
			if err != nil {
				return err
			}
			if !slices.Contains(synonyms, synonym) {
				synonyms = append(synonyms, synonym)
			}
		}
		if len(synonyms) > 0 {
			definition.Synonyms = synonyms
			hasSynonyms = true
		}
	}
	encoded, err := json.Marshal(definition.Synonyms)
	if err != nil {
		return err
	}
	entry := vocabularyWord{wordDefinition: definition}
	var savedSynonyms string
	tx, err := a.db.BeginTx(r.Context(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	err = tx.QueryRowContext(r.Context(), `
		INSERT INTO vocabulary(user_id, word, pinyin, translation, synonyms)
		SELECT ?, ?, ?, ?, ?
		WHERE ? <> '' OR EXISTS (SELECT 1 FROM vocabulary WHERE user_id = ? AND word = ?)
		ON CONFLICT(user_id, word) DO UPDATE SET
			pinyin = CASE WHEN ? THEN excluded.pinyin ELSE vocabulary.pinyin END,
			translation = CASE WHEN ? THEN excluded.translation ELSE vocabulary.translation END,
			synonyms = CASE WHEN ? THEN excluded.synonyms ELSE vocabulary.synonyms END
		RETURNING pinyin, translation, synonyms, learned
	`, r.user.ID, word, entry.Pinyin, entry.Translation, string(encoded),
		entry.Translation, r.user.ID, word, pinyin != "", translation != "", hasSynonyms).
		Scan(&entry.Pinyin, &entry.Translation, &savedSynonyms, &entry.Learned)
	if errors.Is(err, sql.ErrNoRows) {
		return apiError{http.StatusBadRequest, "Добавьте перевод этого слова."}
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal([]byte(savedSynonyms), &entry.Synonyms); err != nil {
		return err
	}
	if err := saveWordSource(tx, r, word); err != nil {
		return err
	}
	var source sql.NullString
	if err := tx.QueryRowContext(r.Context(), `SELECT `+sourceJSON+` FROM vocabulary v WHERE user_id=? AND word=?`, r.user.ID, word).Scan(&source); err != nil {
		return err
	}
	if source.Valid {
		if err := json.Unmarshal([]byte(source.String), &entry.Source); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, entry)
	return nil
}

func (a *app) markWord(w http.ResponseWriter, r apiRequest) error {
	word, err := textField(r.fields["word"], "Слово", 100, false)
	if err != nil {
		return err
	}
	learned, ok := r.fields["learned"].(bool)
	if !ok {
		return apiError{http.StatusBadRequest, "Укажите статус изучения слова."}
	}
	result, err := a.db.ExecContext(r.Context(),
		"UPDATE vocabulary SET learned = ? WHERE user_id = ? AND word = ?", learned, r.user.ID, word)
	if err != nil {
		return err
	}
	return wordChanged(w, result)
}

func (a *app) deleteWord(w http.ResponseWriter, r apiRequest) error {
	word, err := textField(r.fields["word"], "Слово", 100, false)
	if err != nil {
		return err
	}
	result, err := a.db.ExecContext(r.Context(), "DELETE FROM vocabulary WHERE user_id = ? AND word = ?", r.user.ID, word)
	if err != nil {
		return err
	}
	return wordChanged(w, result)
}

func wordChanged(w http.ResponseWriter, result sql.Result) error {
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		return apiError{http.StatusNotFound, "Слово отсутствует в вашем словаре."}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	return nil
}
