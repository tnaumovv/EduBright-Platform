package main

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"time"
	_ "time/tzdata"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY, role TEXT NOT NULL UNIQUE CHECK (role IN ('student', 'teacher')),
	name TEXT NOT NULL, initials TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback_reads (
 submission_id INTEGER PRIMARY KEY REFERENCES submissions(id), graded_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lesson_tasks (
 lesson_id INTEGER PRIMARY KEY REFERENCES lessons(id), assignment_id INTEGER NOT NULL REFERENCES assignments(id)
);
CREATE TABLE IF NOT EXISTS profiles (
 user_id INTEGER PRIMARY KEY REFERENCES users(id),
 first_name TEXT NOT NULL, last_name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS enrollments (
 student_id INTEGER PRIMARY KEY REFERENCES users(id),
 mode TEXT NOT NULL CHECK (mode IN ('group','individual')),
 group_name TEXT NOT NULL,
 CHECK ((mode = 'individual' AND group_name = '') OR (mode = 'group' AND length(group_name) > 0))
);
CREATE TABLE IF NOT EXISTS sessions (
	token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS assignments (
	id INTEGER PRIMARY KEY, title TEXT NOT NULL, module TEXT NOT NULL, description TEXT NOT NULL,
	due_at TEXT NOT NULL, max_score INTEGER NOT NULL CHECK (max_score > 0), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS submissions (
	id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL REFERENCES assignments(id),
	student_id INTEGER NOT NULL REFERENCES users(id),
	file_name TEXT NOT NULL, file BLOB NOT NULL, comment TEXT NOT NULL DEFAULT '',
	submitted_at TEXT NOT NULL, score INTEGER, feedback TEXT, graded_at TEXT,
	UNIQUE(assignment_id, student_id)
);
CREATE TABLE IF NOT EXISTS submission_history (
 id INTEGER PRIMARY KEY, submission_id INTEGER NOT NULL REFERENCES submissions(id),
 file_name TEXT NOT NULL, file BLOB NOT NULL, comment TEXT NOT NULL,
 submitted_at TEXT NOT NULL, feedback TEXT, reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS submission_versions ON submission_history(submission_id,id);
CREATE TRIGGER IF NOT EXISTS archive_submission BEFORE UPDATE OF file ON submissions
BEGIN
 INSERT INTO submission_history(submission_id,file_name,file,comment,submitted_at,feedback,reviewed_at)
 VALUES(OLD.id,OLD.file_name,OLD.file,OLD.comment,OLD.submitted_at,OLD.feedback,OLD.graded_at);
END;
CREATE TABLE IF NOT EXISTS materials (
	id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
	file_name TEXT NOT NULL, file BLOB NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lessons (
	id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
	platform TEXT NOT NULL CHECK (platform IN ('zoom', 'teams')),
	starts_at TEXT NOT NULL, duration INTEGER NOT NULL, url TEXT
);
`

const isoDate = "2006-01-02T15:04:05.000Z"

func openDatabase(path string) (*sql.DB, error) {
	dsn := "file::memory:"
	if path != ":memory:" {
		path, err := filepath.Abs(path)
		if err != nil {
			return nil, err
		}
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			return nil, err
		}
		location := filepath.ToSlash(path)
		if filepath.VolumeName(path) != "" {
			location = "/" + location
		}
		dsn = (&url.URL{Scheme: "file", Path: location}).String()
	}
	pragmas := url.Values{"_pragma": {"foreign_keys(1)", "busy_timeout(5000)", "journal_mode(WAL)"}}
	db, err := sql.Open("sqlite", dsn+"?"+pragmas.Encode())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	if _, err := db.Exec(schema); err != nil {
		db.Close()
		return nil, fmt.Errorf("initialize database: %w", err)
	}
	if err := migrateAccounts(db); err != nil {
		db.Close()
		return nil, err
	}
	if err := seedDatabase(db); err != nil {
		db.Close()
		return nil, fmt.Errorf("seed database: %w", err)
	}
	return db, nil
}

func seedDatabase(db *sql.DB) error {
	zone, err := time.LoadLocation("Asia/Almaty")
	if err != nil {
		return err
	}
	today := time.Now().In(zone)
	relativeDate := func(days, hour int) string {
		return time.Date(today.Year(), today.Month(), today.Day()+days, hour, 0, 0, 0, zone).UTC().Format(isoDate)
	}

	tx, err := db.BeginTx(context.Background(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var hasUsers bool
	if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM users)").Scan(&hasUsers); err != nil {
		return err
	}
	if !hasUsers {
		if err := insertDemoCourse(tx, relativeDate); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(`INSERT OR IGNORE INTO profiles (user_id, first_name, last_name)
 SELECT id, CASE WHEN instr(name,' ')=0 THEN name ELSE substr(name,1,instr(name,' ')-1) END,
 CASE WHEN instr(name,' ')=0 THEN '' ELSE substr(name,instr(name,' ')+1) END FROM users`); err != nil {
		return err
	}
	if _, err := tx.Exec(`INSERT OR IGNORE INTO enrollments (student_id,mode,group_name)
  SELECT id,'group','HSK 1 · Первая группа' FROM users WHERE id=1 AND role='student'`); err != nil {
		return err
	}
	// Both rows are created by insertDemoCourse on a fresh installation.
	if _, err := tx.Exec(`INSERT OR IGNORE INTO lesson_tasks
 SELECT l.id,a.id FROM lessons l JOIN assignments a ON a.id=1
 WHERE l.id=1 AND a.title='Пиньинь и четыре тона';
 UPDATE lessons SET title='Пиньинь и четыре тона' WHERE id=1 AND title='Тоны и произношение'`); err != nil {
		return err
	}
	if err := initGroups(tx); err != nil {
		return err
	}
	if err := initCourses(tx); err != nil {
		return err
	}
	if err := initPublications(tx); err != nil {
		return err
	}
	if err := initLessonMaterials(tx); err != nil {
		return err
	}
	return tx.Commit()
}

func insertDemoCourse(tx *sql.Tx, relativeDate func(int, int) string) error {
	if _, err := tx.Exec(`
		INSERT INTO users (id, role, name, initials) VALUES
		(1, 'student', 'Алина Ким', 'АК'), (2, 'teacher', 'Анна Ли', 'АЛ')
	`); err != nil {
		return err
	}
	assignments := []struct {
		title, module, description string
		days                       int
	}{
		{"Пиньинь и четыре тона", "Модуль 2 · Произношение", "Прочитайте вслух mā, má, mǎ и mà. Запишите, как вы произносите каждый слог, затем добавьте по одному примеру слова на каждый тон. Прикрепите аудиозапись или текстовый файл с примерами.", 2},
		{"Первые 10 иероглифов", "Модуль 2 · Иероглифы", "Потренируйте написание иероглифов 一、二、三、人、口、大、小、中、你、好. Напишите каждый знак трижды и прикрепите фото или скан страницы.", 5},
		{"Приветствие и знакомство", "Модуль 1 · Знакомство", "Составьте короткий диалог знакомства. Используйте 你好、你叫什么名字？ и 我叫… . Укажите пиньинь и перевод.", -2},
		{"Числа от 1 до 10", "Модуль 1 · Первые слова", "Запишите числа от 1 до 10 иероглифами и пиньинем. Придумайте два коротких примера с числами.", -4},
		{"Звуки китайского языка", "Модуль 1 · Введение", "Запишите шесть простых финалей пиньиня и отметьте, какие из них требуют дополнительной практики.", -7},
	}
	for _, a := range assignments {
		if _, err := tx.Exec(`
			INSERT INTO assignments (title, module, description, due_at, max_score, created_at)
			VALUES (?, ?, ?, ?, 100, ?)
		`, a.title, a.module, a.description, relativeDate(a.days, 21), relativeDate(a.days-7, 10)); err != nil {
			return err
		}
	}

	for _, submission := range [][]any{
		{3, "Диалог.txt", []byte("你好！我叫安娜。你叫什么名字？"), relativeDate(-2, 15), nil, nil, nil},
		{4, "Числа.txt", []byte("一 yī, 二 èr, 三 sān, 四 sì, 五 wǔ, 六 liù, 七 qī, 八 bā, 九 jiǔ, 十 shí"), relativeDate(-4, 12), 95, "Все числа записаны верно. Обратите внимание на произношение qī.", relativeDate(-3, 16)},
		{5, "Финали.txt", []byte("a, o, e, i, u, ü"), relativeDate(-7, 10), 88, "Хорошее начало. Ещё раз потренируйте ü.", relativeDate(-6, 16)},
	} {
		if _, err := tx.Exec(`
			INSERT INTO submissions (assignment_id, student_id, file_name, file, submitted_at, score, feedback, graded_at)
			VALUES (?, 1, ?, ?, ?, ?, ?, ?)
		`, submission...); err != nil {
			return err
		}
	}

	materials := []struct {
		title, description, filename, contents string
	}{
		{"Шпаргалка по тонам", "Четыре тона и нейтральный тон с примерами.", "Шпаргалка по тонам.txt", `ЧЕТЫРЕ ТОНА
1. mā 妈 — высокий ровный, «мама».
2. má 麻 — восходящий, «конопля».
3. mǎ 马 — низкий, в изоляции часто с подъёмом в конце, «лошадь».
4. mà 骂 — резко нисходящий, «ругать».
5. ma 吗 — нейтральный тон, вопросительная частица.

Упражнение. Прочитайте пары mā—mǎ, má—mà и запишите себя.
`},
		{"Словарь HSK 1 · Часть 1", "Первые слова для знакомства и коротких диалогов.", "Словарь HSK 1.txt", `СЛОВАРЬ
你 nǐ — ты
我 wǒ — я
好 hǎo — хороший
叫 jiào — называться, звать
名字 míngzi — имя
老师 lǎoshī — учитель
学生 xuésheng — ученик

Пример. 你好！我叫安娜。— Здравствуйте! Меня зовут Анна.
`},
		{"Порядок черт", "Базовые правила письма с примерами.", "Порядок черт.txt", `ПОРЯДОК ЧЕРТ
1. Сверху вниз, например 三.
2. Слева направо, например 川.
3. Горизонтальная черта перед пересекающей её вертикальной, например 十.
4. Внешние черты перед внутренними. Замыкающую черту пишут последней, например 国.
`},
	}
	for i, m := range materials {
		if _, err := tx.Exec(`
			INSERT INTO materials (title, description, file_name, file, created_at) VALUES (?, ?, ?, ?, ?)
		`, m.title, m.description, m.filename, []byte(m.contents), relativeDate(-1-i, 16)); err != nil {
			return err
		}
	}

	_, err := tx.Exec(`
		INSERT INTO lessons (title, description, platform, starts_at, duration) VALUES
		('Тоны и произношение', 'Научимся различать четыре тона и потренируем произношение в коротких парах слогов.', 'zoom', ?, 60),
		('Иероглифы на практике', 'Разберём базовые черты и напишем первые фразы от руки.', 'teams', ?, 60)
	`, relativeDate(1, 19), relativeDate(4, 19))
	return err
}
