package main

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"io/fs"
	"net/url"
	"path"
	"strings"
)

const (
	maxEPUBEntries  = 4096
	maxEPUBXML      = 16 << 20 // Total uncompressed bytes read, including repeated spine references.
	maxEPUBMetadata = 1 << 20
)

var invalidEPUB = errors.New("invalid EPUB")

// Resolve references only to named entries inside this ZIP. No host filesystem or network access.
func epubPath(base, ref string) (string, error) {
	u, err := url.Parse(ref)
	if err != nil || u.IsAbs() || u.Host != "" || u.Path == "" || strings.HasPrefix(u.Path, "/") || strings.ContainsAny(u.Path, "\\\x00") {
		return "", invalidEPUB
	}
	name := path.Join(base, u.Path)
	if !fs.ValidPath(name) || name == "." {
		return "", invalidEPUB
	}
	return name, nil
}

func extractEPUB(data []byte) (string, error) {
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(archive.File) > maxEPUBEntries {
		return "", invalidEPUB
	}
	files := make(map[string]*zip.File, len(archive.File))
	for _, file := range archive.File {
		if _, exists := files[file.Name]; exists {
			return "", invalidEPUB
		}
		files[file.Name] = file
	}
	remaining := maxEPUBXML
	read := func(name string, limit int) ([]byte, error) {
		file := files[name]
		limit = min(limit, remaining)
		if file == nil || file.UncompressedSize64 > uint64(limit) {
			return nil, invalidEPUB
		}
		stream, err := file.Open()
		if err != nil {
			return nil, err
		}
		defer stream.Close()
		data, err := io.ReadAll(io.LimitReader(stream, int64(limit)+1))
		if err != nil || len(data) > limit {
			return nil, invalidEPUB
		}
		remaining -= len(data)
		return data, nil
	}

	data, err = read("META-INF/container.xml", maxEPUBMetadata)
	if err != nil {
		return "", err
	}
	var container struct {
		Rootfiles []struct {
			Path string `xml:"full-path,attr"`
		} `xml:"rootfiles>rootfile"`
	}
	if err := xml.Unmarshal(data, &container); err != nil || len(container.Rootfiles) == 0 {
		return "", invalidEPUB
	}
	packageName, err := epubPath(".", container.Rootfiles[0].Path)
	if err != nil {
		return "", err
	}
	data, err = read(packageName, maxEPUBMetadata)
	if err != nil {
		return "", err
	}
	var pkg struct {
		Items []struct {
			ID   string `xml:"id,attr"`
			Href string `xml:"href,attr"`
			Type string `xml:"media-type,attr"`
		} `xml:"manifest>item"`
		Spine []struct {
			ID string `xml:"idref,attr"`
		} `xml:"spine>itemref"`
	}
	if err := xml.Unmarshal(data, &pkg); err != nil || len(pkg.Spine) > maxEPUBEntries {
		return "", invalidEPUB
	}
	chapters := map[string]string{}
	for _, item := range pkg.Items {
		if item.Type == "application/xhtml+xml" || item.Type == "text/html" {
			chapters[item.ID] = item.Href
		}
	}
	var text strings.Builder
	for _, ref := range pkg.Spine {
		href, ok := chapters[ref.ID]
		if !ok {
			continue // Some fixed-layout publications also list images in the spine.
		}
		name, err := epubPath(path.Dir(packageName), href)
		if err != nil {
			return "", err
		}
		chapter, err := read(name, remaining)
		if err != nil {
			return "", err
		}
		visible, err := chapterText(chapter)
		if err != nil {
			return "", err
		}
		if visible != "" {
			if text.Len() > 0 {
				text.WriteString("\n\n")
			}
			text.WriteString(visible)
		}
	}
	if text.Len() == 0 {
		return "", invalidEPUB
	}
	return text.String(), nil
}

func chapterText(data []byte) (string, error) {
	decoder := xml.NewDecoder(bytes.NewReader(data))
	decoder.Entity = xml.HTMLEntity
	var paragraphs []string
	var line strings.Builder
	finishLine := func() {
		if normalized := strings.Join(strings.Fields(line.String()), " "); normalized != "" {
			paragraphs = append(paragraphs, normalized)
		}
		line.Reset()
	}
	inBody := false
	for {
		token, err := decoder.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return "", err
		}
		switch token := token.(type) {
		case xml.StartElement:
			switch strings.ToLower(token.Name.Local) {
			case "body":
				inBody = true
			case "head", "script", "style", "svg", "rt", "rp":
				if err := decoder.Skip(); err != nil {
					return "", err
				}
			case "p", "div", "section", "h1", "h2", "h3", "h4", "h5", "h6", "li", "br", "blockquote", "tr":
				finishLine()
			}
		case xml.EndElement:
			switch strings.ToLower(token.Name.Local) {
			case "body":
				inBody = false
				finishLine()
			case "p", "div", "section", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "tr":
				finishLine()
			}
		case xml.CharData:
			if inBody {
				line.Write(token)
			}
		}
	}
	return strings.Join(paragraphs, "\n\n"), nil
}
