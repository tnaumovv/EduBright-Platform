package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	_ "embed"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"unicode"
)

//go:embed frequencies.txt.gz
var frequencyData []byte

type segmentationModel struct {
	logProb   map[string]float64
	maxLength int
	unseen    float64
}

var mandarinModel = sync.OnceValue(func() segmentationModel {
	zr, err := gzip.NewReader(bytes.NewReader(frequencyData))
	if err != nil {
		panic(err)
	}
	defer zr.Close()
	m := segmentationModel{logProb: make(map[string]float64)}
	scanner := bufio.NewScanner(zr)
	total := 0.0
	for scanner.Scan() {
		word, f, ok := strings.Cut(scanner.Text(), " ")
		freq, err := strconv.ParseFloat(f, 64)
		if err != nil || !ok || freq <= 0 {
			panic("invalid embedded word frequency")
		}
		m.logProb[word] = math.Log(freq)
		total += freq
		if size := len([]rune(word)); size > m.maxLength {
			m.maxLength = size
		}
	}
	if err := scanner.Err(); err != nil {
		panic(err)
	}
	m.unseen = -math.Log(total)
	for key, score := range m.logProb {
		m.logProb[key] = score + m.unseen
	}
	return m
})

// Choose the most likely sequence of words, allowing an unseen single character.
func (m segmentationModel) splitHan(chars []rune, result []string) []string {
	n := len(chars)
	score := make([]float64, n+1)
	end := make([]int, n)
	for i := n - 1; i >= 0; i-- {
		score[i], end[i] = score[i+1]+m.unseen, i+1
		for j := i + 1; j <= min(n, i+m.maxLength); j++ {
			if probability, ok := m.logProb[string(chars[i:j])]; ok && probability+score[j] >= score[i] {
				score[i], end[i] = probability+score[j], j
			}
		}
	}
	for i := 0; i < n; i = end[i] {
		result = append(result, string(chars[i:end[i]]))
	}
	return result
}

func segmentChinese(text string) []string {
	chars := []rune(text)
	result := []string{}
	for i := 0; i < len(chars); {
		isHan := unicode.Is(unicode.Han, chars[i])
		j := i + 1
		for j < len(chars) && unicode.Is(unicode.Han, chars[j]) == isHan {
			j++
		}
		if isHan {
			result = mandarinModel().splitHan(chars[i:j], result)
		} else {
			result = append(result, string(chars[i:j]))
		}
		i = j
	}
	return result
}

func (a *app) segments(w http.ResponseWriter, r apiRequest) error {
	text, ok := r.fields["text"].(string)
	if !ok || len(text) > 18000 {
		return apiError{400, "Выберите страницу текста для чтения."}
	}
	writeJSON(w, http.StatusOK, segmentChinese(text))
	return nil
}
