package main

import (
	"context"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
	"unicode"
	"unicode/utf8"
)

// Devices without a Mandarin voice can play speech generated on the course server.
var speechSlots = make(chan struct{}, 3)

func (a *app) pronounce(w http.ResponseWriter, r apiRequest) error {
	word := r.URL.Query().Get("word")
	if len(word) == 0 || utf8.RuneCountInString(word) > 64 {
		return apiError{400, "Выберите слово для озвучивания."}
	}
	for _, letter := range word {
		if !unicode.Is(unicode.Han, letter) {
			return apiError{400, "Для озвучивания нужны китайские иероглифы."}
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	select {
	case speechSlots <- struct{}{}:
		defer func() { <-speechSlots }()
	case <-ctx.Done():
		return apiError{503, "Повторите озвучивание через несколько секунд."}
	}
	dir, err := os.MkdirTemp("", "edubright-audio-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	name := filepath.Join(dir, "word.wav")
	kind := "audio/wav"
	rendered := false
	python := filepath.Join(".data", "voice-env", "bin", "python")
	if _, err := os.Stat(python); err == nil {
		rendered = exec.CommandContext(ctx, python, "scripts/reader_voice.py", word, name).Run() == nil
	}
	if !rendered && runtime.GOOS == "darwin" {
		name = filepath.Join(dir, "word.m4a")
		kind = "audio/mp4"
		cmd := exec.CommandContext(ctx, "/usr/bin/say", "-v", "Tingting", "--file-format=m4af", "--data-format=aac", "-o", name, word)
		rendered = cmd.Run() == nil
	}
	if !rendered {
		return apiError{503, "На сервере недоступен китайский голос. Установите китайский голос на устройстве и повторите."}
	}
	audio, err := os.Open(name)
	if err != nil {
		return err
	}
	defer audio.Close()
	w.Header().Set("Content-Type", kind)
	w.Header().Set("Cache-Control", "private, max-age=604800")
	http.ServeContent(w, r.Request, filepath.Base(name), time.Time{}, audio)
	return nil
}
