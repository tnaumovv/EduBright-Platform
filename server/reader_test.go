package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"
	"testing"
)

func TestReaderUpgradeAndPersonalBooks(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "legacy.sqlite")
	legacy, err := openDatabase(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := legacy.Exec("UPDATE users SET name = 'Имя до обновления' WHERE id = 1"); err != nil {
		t.Fatal(err)
	}
	if err := legacy.Close(); err != nil {
		t.Fatal(err)
	}
	server := startTestServer(t, dbPath, t.TempDir())
	guest := browser{t: t, server: server}
	guest.request("GET", "/api/books", "", nil, nil, 401)
	student, teacher := signIn(t, server, roleStudent), signIn(t, server, roleTeacher)
	initial := readJSON[[]readerBook](t, student.request("GET", "/api/books", "", nil, nil, 200))
	if len(initial) == 0 || initial[0].Own || initial[0].Text != "" {
		t.Fatalf("unexpected shared catalog: %+v", initial)
	}

	id := readID(t, student.upload("/api/books", "小书.TXT", "\ufeff第一行。\r\n第二行。", nil, 201))
	bookPath := "/api/books/" + id.String()
	teacher.request("GET", bookPath, "", nil, nil, 404)
	student.upload("/api/books", "binary.txt", "\xff", nil, 400)
	student.upload("/api/books", "archive.epub", "not an EPUB", nil, 400)
	student.upload("/api/books", "picture.png", "中文", nil, 400)

	reopened := startTestServer(t, dbPath, t.TempDir())
	student.server, teacher.server = reopened, reopened
	book := readJSON[readerBook](t, student.request("GET", bookPath, "", nil, nil, 200))
	if !book.Own || book.Title != "小书" || book.Text != "第一行。\n第二行。" {
		t.Fatalf("unexpected reopened book: %+v", book)
	}
	if got := readJSON[[]readerBook](t, teacher.request("GET", "/api/books", "", nil, nil, 200)); len(got) != len(initial) {
		t.Fatalf("expected private upload and single seed, got %d books", len(got))
	}
	me := student.json(http.MethodPost, "/api/session", map[string]any{"role": roleStudent}, http.StatusOK)
	if data := readJSON[user](t, me); data.Name != "Имя до обновления" {
		t.Fatalf("upgrade changed an existing account: %+v", data)
	}
}

func epubFixture(t *testing.T, chapterPath, containerPadding string) []byte {
	t.Helper()
	var archive bytes.Buffer
	w := zip.NewWriter(&archive)
	for name, body := range map[string]string{
		"META-INF/container.xml": `<container>` + containerPadding + `<rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>`,
		"OPS/book.opf":           `<package><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="` + chapterPath + `" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>`,
		"OPS/a.xhtml":            `<html><body><p>再见。</p></body></html>`,
		"OPS/text/b page.xhtml":  `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Hidden</title></head><body><h1>第一章</h1><p>你<strong>好</strong>！<script>hidden</script></p></body></html>`,
	} {
		f, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := f.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return archive.Bytes()
}

func TestReaderEPUB(t *testing.T) {
	student := signIn(t, testServer(t), roleStudent)
	fields := map[string]string{"title": "Рассказы", "level": "HSK 1", "genre": "Проза"}
	id := readID(t, student.upload("/api/books", "stories.epub", string(epubFixture(t, "text/b%20page.xhtml", "")), fields, 201))
	book := readJSON[readerBook](t, student.request("GET", "/api/books/"+id.String(), "", nil, nil, 200))
	if book.Text != "第一章\n\n你好！\n\n再见。" || book.Title != fields["title"] ||
		book.Level != fields["level"] || book.Genre != fields["genre"] {
		t.Fatalf("unexpected EPUB: %+v", book)
	}
	for _, invalid := range []string{"../../outside.xhtml", "https://example.org/a.xhtml"} {
		student.upload("/api/books", "invalid.epub", string(epubFixture(t, invalid, "")), fields, 400)
	}
}

func TestReaderLimitsExpandedEPUBMetadata(t *testing.T) {
	// A valid EPUB with highly compressible padding in its container document.
	archive := epubFixture(t, "text/b%20page.xhtml", strings.Repeat(" ", maxEPUBMetadata))
	if _, err := extractEPUB(archive); err == nil {
		t.Fatal("accepted oversized compressed metadata")
	}
}

func TestReaderWordOnlySavePreservesOverrides(t *testing.T) {
	student := signIn(t, testServer(t), roleStudent)
	tweaked := map[string]any{"word": "你好", "translation": "приветствую тебя", "pinyin": "nǐhǎo", "synonyms": []string{"嗨"}}
	student.json("POST", "/api/vocabulary", tweaked, 200)
	entry := readJSON[vocabularyWord](t, student.json("POST", "/api/vocabulary", map[string]string{"word": "你好"}, 200))
	if entry.Translation != tweaked["translation"] || entry.Pinyin != tweaked["pinyin"] || strings.Join(entry.Synonyms, "") != "嗨" {
		t.Fatalf("word-only save replaced personal fields: %+v", entry)
	}
	student.json("POST", "/api/vocabulary", map[string]string{"word": "我的自造测试词"}, 400)
}

func TestReaderVocabularyPrivacyAndIdempotence(t *testing.T) {
	server := testServer(t)
	student, teacher := signIn(t, server, roleStudent), signIn(t, server, roleTeacher)
	known := readJSON[wordDefinition](t, student.request("GET", "/api/words?word="+url.QueryEscape("你好"), "", nil, nil, 200))
	if known.Word != "你好" || known.Pinyin == "" || known.Translation == "" {
		t.Fatalf("missing dictionary entry for 你好: %+v", known)
	}
	word := "我的自造测试词"
	path := "/api/words?word=" + url.QueryEscape(word)
	unknown := readJSON[wordDefinition](t, student.request("GET", path, "", nil, nil, 200))
	if unknown.Word != word || unknown.Translation != "" || unknown.Pinyin != "" || unknown.Synonyms == nil {
		t.Fatalf("unexpected fallback: %+v", unknown)
	}
	data := map[string]any{"word": word, "translation": "мой термин", "pinyin": "wǒ de", "synonyms": []string{"近义词"}}
	student.json("POST", "/api/vocabulary", data, 200)
	progress := map[string]any{"word": word, "learned": true}
	teacher.json("PATCH", "/api/vocabulary", progress, 404)
	teacher.json("DELETE", "/api/vocabulary", data, 404)
	student.json("PATCH", "/api/vocabulary", progress, 200)
	repeated := readJSON[vocabularyWord](t, student.json("POST", "/api/vocabulary", map[string]string{"word": word}, 200))
	if !repeated.Learned || repeated.Translation != "мой термин" || repeated.Pinyin != "wǒ de" || strings.Join(repeated.Synonyms, "") != "近义词" {
		t.Fatalf("duplicate save lost data: %+v", repeated)
	}
	readWords := func(b browser) []vocabularyWord {
		return readJSON[[]vocabularyWord](t, b.request("GET", "/api/vocabulary", "", nil, nil, 200))
	}
	if len(readWords(student)) != 1 || len(readWords(teacher)) != 0 {
		t.Fatal("unexpected profile vocabulary")
	}
	teacher.json("POST", "/api/vocabulary", map[string]string{"word": word, "translation": "другой перевод"}, 200)
	student.json("DELETE", "/api/vocabulary", data, 200)
	if len(readWords(student)) != 0 || len(readWords(teacher)) != 1 {
		t.Fatal("deletion crossed profiles")
	}
}

func TestVocabularySourceTracksExactPrivateOccurrence(t *testing.T) {
	srv := testServer(t)
	student, teacher := signIn(t, srv, roleStudent), signIn(t, srv, roleTeacher)
	id := readID(t, student.upload("/api/books", "课.txt", "你好。\n😀他说：“你好！”", nil, 201))
	record := map[string]any{"word": "你好", "source": map[string]any{"bookId": id, "offset": 10}}
	teacher.json("POST", "/api/vocabulary", record, 404)
	saved := readJSON[vocabularyWord](t, student.json("POST", "/api/vocabulary", record, 200))
	if saved.Source == nil || saved.Source.Sentence != "😀他说：“你好！”" || saved.Source.Title != "课" || saved.Source.Offset != 10 {
		t.Fatalf("unexpected source: %+v", saved.Source)
	}
	record["source"] = map[string]any{"bookId": id, "offset": 0}
	student.json("POST", "/api/vocabulary", record, 200)
	list := readJSON[[]vocabularyWord](t, student.request("GET", "/api/vocabulary", "", nil, nil, 200))
	if len(list) != 1 || list[0].Source == nil || *list[0].Source != *saved.Source {
		t.Fatalf("lost original occurrence: %+v", list)
	}
	record["source"] = map[string]any{"bookId": id, "offset": 5}
	student.json("POST", "/api/vocabulary", record, 400)
	student.json("DELETE", "/api/vocabulary", map[string]any{"word": "你好"}, 200)
	again := readJSON[vocabularyWord](t, student.json("POST", "/api/vocabulary", map[string]any{"word": "你好"}, 200))
	if again.Source != nil {
		t.Fatal("deleted word retained its source")
	}
}
