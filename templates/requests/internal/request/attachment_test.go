package request

import (
	"errors"
	"strings"
	"testing"
)

func TestOnlyReadableFilesAreTaken(t *testing.T) {
	long := strings.Repeat("a", maxReadableBytes+1)
	for name, c := range map[string]struct {
		content string
		kind    string
		problem error
	}{
		"list.pdf":      {content: "%PDF-1.7 ...", kind: PDF},
		"List.HTML":     {content: "<h1>Price</h1>", kind: "text/html"},
		"not.md":        {content: "# Title", kind: "text/markdown"},
		"embedded.html": {content: "<img src=\"data:image/png;base64," + long + "\">Price", kind: "text/html"},
		"locked.pdf":    {content: "%PDF-1.7 /Encrypt 5 0 R", problem: ErrAttachmentLocked},
		"long.md":       {content: long, problem: ErrAttachmentTooLong},
		"old.html":      {content: "\xfe\xfd", problem: ErrAttachmentUnreadable},
		"bos.md":        {content: " \n", problem: ErrAttachmentUnreadable},
		"program.exe":   {content: "MZ", problem: ErrAttachmentType},
		"fake.pdf":      {content: "not a PDF", problem: ErrAttachmentType},
	} {
		made, err := NewAttachment(name, []byte(c.content))
		if !errors.Is(err, c.problem) || made.Type != c.kind {
			t.Errorf("%s: got %q %v", name, made.Type, err)
		}
	}
}

func TestTheTextOfAFileLeavesOutItsEmbeddedPictures(t *testing.T) {
	made := Attachment{Content: []byte("<img src=\"data:image/png;base64,AAAA\">Price")}
	if made.Text() != "<img src=\"data:,\">Price" {
		t.Errorf("got %s", made.Text())
	}
}

func TestAFileNameHoldsNoFolderAndNoLineBreak(t *testing.T) {
	for given, wanted := range map[string]string{"C:\\documents\\a.pdf": "a.pdf", "../../b\n.md": "b .md", "": unnamed, "..": unnamed} {
		if got := fileName(given); got != wanted {
			t.Errorf("%q became %q", given, got)
		}
	}
}

func TestTheNewestAttachmentsAreDeliveredWhenAllDoNotFit(t *testing.T) {
	half := make([]byte, maxDeliveredBytes/2)
	kept := newestThatFit([]Attachment{{ID: "a", Content: half}, {ID: "b", Content: half}, {ID: "c", Content: half}})
	if len(kept) != 2 || kept[0].ID != "b" {
		t.Errorf("kept %d", len(kept))
	}
}
