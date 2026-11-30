package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	maxJSONSize  = 32 * 1024
	maxFileSize  = 15 * 1024 * 1024
	maxFields    = 5
	maxFieldSize = 12_000
)

var filePattern = regexp.MustCompile(`(?i)\.(pdf|docx?|pptx?|xlsx?|zip|txt|md|jpe?g|png|webp|mp3|m4a|ogg|wav|webm|mp4)$`)

func readJSONFields(w http.ResponseWriter, r *http.Request) (map[string]any, error) {
	mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if mediaType != "application/json" {
		return nil, nil
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxJSONSize))
	decoder.UseNumber()
	var fields map[string]any
	switch err := decoder.Decode(&fields); {
	case errors.Is(err, io.EOF):
		return nil, nil
	case err != nil:
		return nil, invalidJSON(err)
	case fields == nil:
		return nil, invalidJSON(nil)
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		return nil, invalidJSON(err)
	}
	return fields, nil
}

func invalidJSON(err error) error {
	var oversized *http.MaxBytesError
	if errors.As(err, &oversized) {
		return apiError{http.StatusRequestEntityTooLarge, "Не удалось прочитать запрос."}
	}
	return apiError{http.StatusBadRequest, "Не удалось прочитать запрос."}
}

func textField(value any, label string, limit int, optional bool) (string, error) {
	raw, _ := value.(string)
	text := strings.TrimSpace(raw)
	length := 0
	for _, r := range text {
		length++
		if r > 0xffff {
			length++
		}
	}
	if (text == "" && !optional) || length > limit {
		if optional {
			return "", apiError{http.StatusBadRequest, fmt.Sprintf("Поле «%s» должно содержать до %d символов.", label, limit)}
		}
		return "", apiError{http.StatusBadRequest, fmt.Sprintf("Заполните поле «%s» (до %d символов).", label, limit)}
	}
	return text, nil
}

func integerField(value any, label string, min, max int) (int, error) {
	var raw string
	switch value := value.(type) {
	case json.Number:
		raw = value.String()
	case string:
		raw = strings.TrimSpace(value)
	}
	n, err := strconv.ParseFloat(raw, 64)
	if err != nil || math.IsNaN(n) || n != math.Trunc(n) || n < float64(min) || n > float64(max) {
		return 0, apiError{http.StatusBadRequest, fmt.Sprintf("%s — целое число от %d до %d.", label, min, max)}
	}
	return int(n), nil
}

func dateField(value any, label string) (string, error) {
	text, _ := value.(string)
	for _, layout := range []string{
		time.RFC3339Nano, "2006-01-02T15:04Z07:00", "2006-01-02T15:04:05Z0700",
		"2006-01-02T15:04Z0700", "2006-01-02T15:04:05", "2006-01-02T15:04",
	} {
		if parsed, err := time.ParseInLocation(layout, text, time.Local); err == nil {
			return parsed.UTC().Format(isoDate), nil
		}
	}
	return "", apiError{http.StatusBadRequest, fmt.Sprintf("Укажите дату и время для поля «%s».", label)}
}

type uploadedFile struct {
	name     string
	contents []byte
}

func readUpload(w http.ResponseWriter, r *http.Request) (uploadedFile, map[string]string, error) {
	return readUploadWithFormats(w, r, filePattern, "Выберите документ, изображение, архив, аудио или видео из списка форматов.")
}

func readUploadWithFormats(w http.ResponseWriter, r *http.Request, allowed *regexp.Regexp, formatMessage string) (uploadedFile, map[string]string, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxFileSize+maxFields*maxFieldSize+32*1024)
	reader, err := r.MultipartReader()
	if errors.Is(err, http.ErrNotMultipart) {
		return uploadedFile{}, nil, apiError{http.StatusBadRequest, "Прикрепите файл с содержимым."}
	}
	singleFileError := apiError{http.StatusBadRequest, "Прикрепите один файл."}
	sizeError := apiError{http.StatusBadRequest, "Файл должен весить до 15 МБ."}
	if err != nil {
		return uploadedFile{}, nil, singleFileError
	}

	fields := make(map[string]string)
	fieldCount := 0
	var file uploadedFile
	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return uploadedFile{}, nil, singleFileError
		}

		if part.FileName() == "" {
			fieldCount++
			if fieldCount > maxFields {
				return uploadedFile{}, nil, singleFileError
			}
			data, err := io.ReadAll(io.LimitReader(part, maxFieldSize+1))
			if err != nil || len(data) > maxFieldSize {
				return uploadedFile{}, nil, singleFileError
			}
			fields[part.FormName()] = string(data)
			continue
		}

		if part.FormName() != "file" || file.name != "" {
			return uploadedFile{}, nil, singleFileError
		}
		file.name = part.FileName()
		file.contents, err = io.ReadAll(io.LimitReader(part, maxFileSize+1))
		var oversized *http.MaxBytesError
		if errors.As(err, &oversized) || len(file.contents) > maxFileSize {
			return uploadedFile{}, nil, sizeError
		}
		if err != nil {
			return uploadedFile{}, nil, singleFileError
		}
	}

	if len(file.contents) == 0 {
		return uploadedFile{}, nil, apiError{http.StatusBadRequest, "Прикрепите файл с содержимым."}
	}
	name := fields["fileName"]
	if name == "" {
		name = file.name
	}
	name, err = textField(name, "Имя файла", 200, false)
	if err != nil {
		return uploadedFile{}, nil, err
	}
	name = strings.ReplaceAll(name, "\\", "/")
	if index := strings.LastIndexByte(name, '/'); index >= 0 {
		name = name[index+1:]
	}
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return -1
		}
		return r
	}, name)
	if !allowed.MatchString(name) {
		return uploadedFile{}, nil, apiError{http.StatusBadRequest, formatMessage}
	}
	file.name = name
	return file, fields, nil
}

func meetingURL(value any, platform string) (string, error) {
	text, err := textField(value, "Ссылка на встречу", 2000, false)
	if err != nil {
		return "", err
	}
	link, err := url.Parse(text)
	if err != nil || link.Host == "" {
		return "", apiError{http.StatusBadRequest, "Укажите полную ссылку на встречу, начиная с https://."}
	}
	host := strings.ToLower(link.Hostname())
	zoom := host == "zoom.us" || strings.HasSuffix(host, ".zoom.us")
	teams := host == "teams.microsoft.com" || host == "teams.live.com" || host == "teams.cloud.microsoft"
	validHost := platform == "zoom" && zoom || platform == "teams" && teams
	if !strings.EqualFold(link.Scheme, "https") || (link.Port() != "" && link.Port() != "443") ||
		link.User != nil || !validHost || link.Path == "" || link.Path == "/" {
		return "", apiError{http.StatusBadRequest, "Укажите ссылку на встречу в выбранной платформе."}
	}
	link.Scheme, link.Host = "https", host
	return link.String(), nil
}
