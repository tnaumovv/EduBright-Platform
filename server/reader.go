package main

import (
	"database/sql"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"path"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

//go:embed catalog.json
var bookCatalog []byte

type readerBook struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Level string `json:"level"`
	Genre string `json:"genre"`
	Own   bool   `json:"own"`
	Text  string `json:"text,omitempty"`
}

var bookFormats = regexp.MustCompile(`(?i)\.(txt|epub)$`)

func (a *app) initReader() error {
	var books []readerBook
	if err := json.Unmarshal(bookCatalog, &books); err != nil {
		return fmt.Errorf("read book catalog: %w", err)
	}
	tx, err := a.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`
		CREATE TABLE IF NOT EXISTS books (
			id INTEGER PRIMARY KEY, owner_id INTEGER REFERENCES users(id),
			title TEXT NOT NULL, level TEXT NOT NULL, genre TEXT NOT NULL, text TEXT NOT NULL
		);
		CREATE UNIQUE INDEX IF NOT EXISTS catalog_book_title ON books(title) WHERE owner_id IS NULL;
		CREATE INDEX IF NOT EXISTS books_owner ON books(owner_id);
		CREATE TABLE IF NOT EXISTS vocabulary (
			user_id INTEGER NOT NULL REFERENCES users(id), word TEXT NOT NULL,
			pinyin TEXT NOT NULL, translation TEXT NOT NULL, synonyms TEXT NOT NULL,
			learned INTEGER NOT NULL DEFAULT 0 CHECK (learned IN (0,1)),
			PRIMARY KEY(user_id, word)
        );
        CREATE TABLE IF NOT EXISTS vocabulary_sources (
            user_id INTEGER NOT NULL, word TEXT NOT NULL, book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
            offset INTEGER NOT NULL, sentence TEXT NOT NULL, PRIMARY KEY(user_id,word),
            FOREIGN KEY(user_id,word) REFERENCES vocabulary(user_id,word) ON DELETE CASCADE
        );`); err != nil {
		return err
	}
	for _, book := range books {
		if _, err := tx.Exec(`
			INSERT INTO books(title, level, genre, text) VALUES (?, ?, ?, ?)
			ON CONFLICT(title) WHERE owner_id IS NULL DO UPDATE SET
				level = excluded.level, genre = excluded.genre, text = excluded.text
			WHERE books.level <> excluded.level OR books.genre <> excluded.genre OR books.text <> excluded.text
		`, book.Title, book.Level, book.Genre, book.Text); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	a.route("GET /api/books", roleAny, a.books)
	a.route("POST /api/books", roleAny, a.uploadBook)
	a.route("GET /api/books/{id}", roleAny, a.book)
	a.route("GET /api/words", roleAny, a.findWord)
	a.route("GET /api/vocabulary", roleAny, a.vocabulary)
	a.route("POST /api/vocabulary", roleAny, a.saveWord)
	a.route("PATCH /api/vocabulary", roleAny, a.markWord)
	a.route("DELETE /api/vocabulary", roleAny, a.deleteWord)
	return nil
}

func (a *app) books(w http.ResponseWriter, r apiRequest) error {
	rows, err := a.db.QueryContext(r.Context(), `
		SELECT id, title, level, genre, owner_id IS NOT NULL
		FROM books WHERE owner_id IS NULL OR owner_id = ? ORDER BY id
	`, r.user.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	books := []readerBook{}
	for rows.Next() {
		var book readerBook
		if err := rows.Scan(&book.ID, &book.Title, &book.Level, &book.Genre, &book.Own); err != nil {
			return err
		}
		books = append(books, book)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, books)
	return nil
}

func (a *app) book(w http.ResponseWriter, r apiRequest) error {
	var book readerBook
	err := a.db.QueryRowContext(r.Context(), `
		SELECT id, title, level, genre, owner_id IS NOT NULL, text
		FROM books WHERE id = ? AND (owner_id IS NULL OR owner_id = ?)
	`, r.PathValue("id"), r.user.ID).Scan(&book.ID, &book.Title, &book.Level, &book.Genre, &book.Own, &book.Text)
	if errors.Is(err, sql.ErrNoRows) {
		return apiError{http.StatusNotFound, "Книга недоступна."}
	}
	if err != nil {
		return err
	}
	writeJSON(w, http.StatusOK, book)
	return nil
}

func (a *app) uploadBook(w http.ResponseWriter, r apiRequest) error {
	file, fields, err := readUploadWithFormats(w, r.Request, bookFormats, "Выберите книгу в формате TXT или EPUB.")
	if err != nil {
		return err
	}
	title := fields["title"]
	if strings.TrimSpace(title) == "" {
		title = strings.TrimSuffix(file.name, path.Ext(file.name))
	}
	title, err = textField(title, "Название", 160, false)
	if err != nil {
		return err
	}
	level, err := textField(fields["level"], "Уровень", 32, true)
	if err != nil {
		return err
	}
	if level == "" {
		level = "Без уровня"
	}
	genre, err := textField(fields["genre"], "Жанр", 80, true)
	if err != nil {
		return err
	}
	if genre == "" {
		genre = "Другое"
	}
	var text string
	if strings.EqualFold(path.Ext(file.name), ".epub") {
		text, err = extractEPUB(file.contents)
		if err != nil {
			return apiError{http.StatusBadRequest, "Не удалось прочитать EPUB. Проверьте, что книга содержит открытый текст и исправна."}
		}
	} else {
		if !utf8.Valid(file.contents) {
			return apiError{http.StatusBadRequest, "Сохраните текстовый файл в кодировке UTF-8."}
		}
		text = strings.TrimPrefix(string(file.contents), "\uFEFF")
		text = strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n")
	}
	text = strings.TrimSpace(text)
	if text == "" || strings.IndexFunc(text, func(c rune) bool { return unicode.IsControl(c) && !unicode.IsSpace(c) }) >= 0 {
		return apiError{http.StatusBadRequest, "Файл должен содержать читаемый текст."}
	}
	result, err := a.db.ExecContext(r.Context(), `
		INSERT INTO books(owner_id, title, level, genre, text) VALUES (?, ?, ?, ?, ?)
	`, r.user.ID, title, level, genre, text)
	return created(w, result, err)
}
