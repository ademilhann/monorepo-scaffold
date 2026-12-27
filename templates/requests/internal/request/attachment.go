package request

import (
	"bytes"
	"crypto/rand"
	"errors"
	"net/http"
	"path"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	MaxAttachmentBytes = 5 << 20
	maxReadableBytes   = 200 << 10
	maxDeliveredBytes  = 20 << 20
	maxNameLength      = 120

	PDF          = "application/pdf"
	unnamed      = "File"
	embeddedGone = "data:,"
)

var (
	ErrAttachmentType       = errors.New("Only photos and PDF, HTML or MD files can be added.")
	ErrAttachmentTooLarge   = errors.New("The file is too large. The limit is 5 MB.")
	ErrAttachmentTooLong    = errors.New("The text in this file is too long. Add the part that matters as its own file.")
	ErrAttachmentLocked     = errors.New("This PDF is locked. Add a copy without a password.")
	ErrAttachmentUnreadable = errors.New("The text in this file could not be read. Save it as a PDF and try again.")
	ErrAttachmentMissing    = errors.New("The file was not found. Add it again.")
	ErrAttachmentRefused    = errors.New("the agent platform refused the message with its attachments")

	pictureTypes = []string{"image/png", "image/jpeg", "image/webp"}
	textTypes    = map[string]string{".html": "text/html", ".htm": "text/html", ".md": "text/markdown", ".markdown": "text/markdown"}
	embedded     = regexp.MustCompile(`data:[\w/+.;=-]+;base64,[A-Za-z0-9+/=]+`)
)

type Attachment struct {
	ID        string
	RequestID int64
	Name      string
	Type      string
	Content   []byte
}

func NewAttachment(name string, content []byte) (Attachment, error) {
	if len(content) > MaxAttachmentBytes {
		return Attachment{}, ErrAttachmentTooLarge
	}
	made := Attachment{ID: rand.Text(), Name: fileName(name), Type: typeOf(name, content), Content: content}
	switch {
	case made.Type == "":
		return Attachment{}, ErrAttachmentType
	case made.Type == PDF && bytes.Contains(content, []byte("/Encrypt")):
		return Attachment{}, ErrAttachmentLocked
	case made.IsPicture() || made.Type == PDF:
		return made, nil
	case !utf8.Valid(content) || bytes.IndexByte(content, 0) >= 0 || strings.TrimSpace(made.Text()) == "":
		return Attachment{}, ErrAttachmentUnreadable
	case len(made.Text()) > maxReadableBytes:
		return Attachment{}, ErrAttachmentTooLong
	}
	return made, nil
}

func typeOf(name string, content []byte) string {
	if kind := http.DetectContentType(content); kind == PDF || slices.Contains(pictureTypes, kind) {
		return kind
	}
	return textTypes[strings.ToLower(path.Ext(name))]
}

func (a Attachment) IsPicture() bool {
	return slices.Contains(pictureTypes, a.Type)
}

func (a Attachment) Text() string {
	return embedded.ReplaceAllString(string(a.Content), embeddedGone)
}

func fileName(name string) string {
	name = strings.Join(strings.Fields(path.Base(strings.ReplaceAll(name, "\\", "/"))), " ")
	if letters := []rune(name); len(letters) > maxNameLength {
		name = string(letters[len(letters)-maxNameLength:])
	}
	if strings.Trim(name, "./") == "" {
		return unnamed
	}
	return name
}

func newestThatFit(attachments []Attachment) []Attachment {
	room := maxDeliveredBytes
	for i := len(attachments) - 1; i >= 0; i-- {
		if room -= len(attachments[i].Content); room < 0 {
			return attachments[i+1:]
		}
	}
	return attachments
}

func withoutAttachments(outgoing Outgoing, attachments []Attachment) Outgoing {
	names := make([]string, len(attachments))
	for i, attachment := range attachments {
		names[i] = attachment.Name
	}
	outgoing.Text += "\n\n(The attached files could not be opened: " + strings.Join(names, ", ") + ". You cannot see them. If the person is there, say so and ask for a shorter file or a screenshot.)"
	return outgoing
}
