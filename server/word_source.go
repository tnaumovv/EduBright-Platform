package main

import (
	"database/sql"
	"errors"
	"strings"
	"unicode/utf8"
)

type wordSource struct {
	BookID   int64  `json:"bookId"`
	Title    string `json:"title"`
	Offset   int    `json:"offset"`
	Sentence string `json:"sentence"`
}

// Browser text offsets count UTF-16 units, including skipped page separators.
func sentenceAt(text, word string, offset int) (string, bool) {
	boundary := func(r rune) bool { return strings.ContainsRune("。！？.!?\n\r\f", r) }
	units := 0
	for pos, r := range text {
		if units == offset {
			if !strings.HasPrefix(text[pos:], word) {
				return "", false
			}
			start := strings.LastIndexFunc(text[:pos], boundary)
			if start < 0 {
				start = 0
			} else {
				_, n := utf8.DecodeRuneInString(text[start:])
				start += n
				start += len(text[start:pos]) - len(strings.TrimLeft(text[start:pos], "”’」』"))
			}
			end := pos + len(word)
			for _, tail := range text[end:] {
				end += utf8.RuneLen(tail)
				if boundary(tail) {
					break
				}
			}
			for _, tail := range text[end:] {
				if !strings.ContainsRune("”’」』。！？!?", tail) {
					break
				}
				end += utf8.RuneLen(tail)
			}
			return strings.TrimSpace(text[start:end]), true
		}
		units++
		if r > 0xffff {
			units++
		}
		if units > offset {
			break
		}
	}
	return "", false
}

func saveWordSource(tx *sql.Tx, r apiRequest, word string) error {
	raw, present := r.fields["source"]
	if !present {
		return nil
	}
	source, ok := raw.(map[string]any)
	if !ok {
		return apiError{400, "Неверная ссылка на книгу."}
	}
	id, err := integerField(source["bookId"], "Книга", 1, 1<<52)
	if err != nil {
		return err
	}
	offset, err := integerField(source["offset"], "Позиция слова", 0, 1<<30)
	if err != nil {
		return err
	}
	var text string
	err = tx.QueryRowContext(r.Context(), "SELECT text FROM books WHERE id=? AND (owner_id IS NULL OR owner_id=?)", id, r.user.ID).Scan(&text)
	if errors.Is(err, sql.ErrNoRows) {
		return apiError{404, "Книга недоступна."}
	}
	if err != nil {
		return err
	}
	sentence, ok := sentenceAt(text, word, offset)
	if !ok {
		return apiError{400, "Слово не найдено в указанном месте книги."}
	}
	_, err = tx.ExecContext(r.Context(), `INSERT INTO vocabulary_sources(user_id,word,book_id,offset,sentence) VALUES(?,?,?,?,?)
    ON CONFLICT(user_id,word) DO NOTHING`, r.user.ID, word, id, offset, sentence)
	return err
}

const sourceJSON = `(SELECT json_object('bookId',b.id,'title',b.title,'offset',s.offset,'sentence',s.sentence)
 FROM vocabulary_sources s JOIN books b ON b.id=s.book_id WHERE s.user_id=v.user_id AND s.word=v.word)`
