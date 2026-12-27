package store

import (
	"testing"

	"ms-requests/internal/request"
)

func TestTheMailboxKeepsDevicesChoicesAndWhatWasSaid(t *testing.T) {
	s := openStore(t)
	mailbox := Mailbox{s}
	grace := addUser(t, s, "grace")
	if recipients, err := mailbox.Recipients(t.Context()); err != nil || len(recipients) != 0 {
		t.Fatalf("a person without a device is a recipient: %v %v", recipients, err)
	}
	device := request.Device{Endpoint: "https://push.test/1", Key: "k", Secret: "s"}
	for range 2 {
		if err := mailbox.AddDevice(t.Context(), grace, device); err != nil {
			t.Fatal(err)
		}
	}
	for _, on := range []bool{true, false} {
		if err := mailbox.Choose(t.Context(), grace, request.Choice{Kind: request.NoticeLive, On: on}); err != nil {
			t.Fatal(err)
		}
	}
	recipients, err := mailbox.Recipients(t.Context())
	if err != nil || len(recipients) != 1 || recipients[0].UserID != grace || !recipients[0].Admin || recipients[0].Since.IsZero() {
		t.Fatalf("recipients %+v %v", recipients, err)
	}
	if on, known := recipients[0].Choices[request.NoticeLive]; on || !known {
		t.Errorf("choices %v", recipients[0].Choices)
	}
	notice := request.Notice{Kind: request.NoticeLive, RequestID: 1, Moment: noon}
	for _, want := range []bool{true, false} {
		if isNew, err := mailbox.Claim(t.Context(), grace, notice); err != nil || isNew != want {
			t.Errorf("claim %v %v, want %v", isNew, err, want)
		}
	}
	if err := mailbox.RemoveDevice(t.Context(), device.Endpoint); err != nil {
		t.Fatal(err)
	}
	if devices, err := mailbox.Devices(t.Context(), grace); err != nil || len(devices) != 0 {
		t.Errorf("devices %v %v", devices, err)
	}
}

func TestASecretKeyIsKept(t *testing.T) {
	s := openStore(t)
	if value, err := s.SecretKey(t.Context(), "push"); err != nil || value != "" {
		t.Fatalf("value %q %v", value, err)
	}
	if err := s.SaveSecretKey(t.Context(), "push", "abc"); err != nil {
		t.Fatal(err)
	}
	if value, err := s.SecretKey(t.Context(), "push"); err != nil || value != "abc" {
		t.Errorf("value %q %v", value, err)
	}
}
