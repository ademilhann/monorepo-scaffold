package push

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"sf-requests/internal/request"
)

const (
	callTimeout = 10 * time.Second
	attempts    = 3
	keepFor     = "43200"
)

var pushServices = []string{"fcm.googleapis.com", "push.apple.com", "push.services.mozilla.com", "notify.windows.com"}

type Courier struct {
	identity identity
	contact  string
	services []string
	client   *http.Client
	now      func() time.Time
	pause    time.Duration
}

func NewCourier(ctx context.Context, keys KeyStore, contact string, now func() time.Time) (*Courier, error) {
	found, err := loadIdentity(ctx, keys)
	if err != nil {
		return nil, fmt.Errorf("could not prepare the notification key: %w", err)
	}
	return &Courier{identity: found, contact: contact, services: pushServices, client: &http.Client{Timeout: callTimeout, CheckRedirect: stayHere}, now: now, pause: time.Second}, nil
}

func stayHere(*http.Request, []*http.Request) error {
	return http.ErrUseLastResponse
}

func (c *Courier) PublicKey() string {
	return c.identity.public
}

func (c *Courier) Accepts(device request.Device) bool {
	address, err := url.Parse(device.Endpoint)
	if err != nil || address.Scheme != "https" || address.Port() != "" || !c.knows(address.Hostname()) {
		return false
	}
	_, _, err = keysOf(device)
	return err == nil
}

func (c *Courier) knows(host string) bool {
	return slices.ContainsFunc(c.services, func(service string) bool { return host == service || strings.HasSuffix(host, "."+service) })
}

func (c *Courier) Deliver(ctx context.Context, device request.Device, push request.Push) error {
	message, err := json.Marshal(push)
	if err != nil {
		return err
	}
	key, secret, err := keysOf(device)
	if err != nil {
		return err
	}
	address, err := url.Parse(device.Endpoint)
	if err != nil {
		return err
	}
	pledge, err := c.identity.pledge(address.Scheme+"://"+address.Host, c.contact, c.now())
	if err != nil {
		return err
	}
	sender, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	salt := make([]byte, saltLength)
	_, _ = rand.Read(salt)
	sealed, err := seal(message, key, secret, sender, salt)
	if err != nil {
		return err
	}
	for attempt := range attempts {
		var again bool
		if again, err = c.post(ctx, device.Endpoint, push.Tag, pledge, sealed); !again {
			return err
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(time.Duration(attempt+1) * c.pause):
		}
	}
	return err
}

func (c *Courier) post(ctx context.Context, endpoint, tag, pledge string, sealed []byte) (again bool, err error) {
	call, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(sealed))
	if err != nil {
		return false, err
	}
	call.Header.Set("Authorization", pledge)
	call.Header.Set("Content-Encoding", "aes128gcm")
	call.Header.Set("Content-Type", "application/octet-stream")
	call.Header.Set("TTL", keepFor)
	call.Header.Set("Urgency", "high")
	call.Header.Set("Topic", tag)
	response, err := c.client.Do(call)
	if err != nil {
		return true, err
	}
	defer response.Body.Close()
	switch {
	case response.StatusCode == http.StatusNotFound || response.StatusCode == http.StatusGone:
		return false, request.ErrDeviceGone
	case response.StatusCode == http.StatusTooManyRequests || response.StatusCode >= http.StatusInternalServerError:
		return true, fmt.Errorf("the notification service answered %d", response.StatusCode)
	case response.StatusCode >= http.StatusMultipleChoices:
		return false, fmt.Errorf("the notification service answered %d", response.StatusCode)
	}
	return false, nil
}

func keysOf(device request.Device) (*ecdh.PublicKey, []byte, error) {
	raw, err := encoding.DecodeString(strings.TrimRight(device.Key, "="))
	if err != nil {
		return nil, nil, err
	}
	key, err := ecdh.P256().NewPublicKey(raw)
	if err != nil {
		return nil, nil, err
	}
	secret, err := encoding.DecodeString(strings.TrimRight(device.Secret, "="))
	return key, secret, err
}
