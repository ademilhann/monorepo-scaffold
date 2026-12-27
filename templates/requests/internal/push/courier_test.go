package push

import (
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"ms-requests/internal/request"
)

type memoryKeys map[string]string

func (m memoryKeys) SecretKey(_ context.Context, name string) (string, error) { return m[name], nil }

func (m memoryKeys) SaveSecretKey(_ context.Context, name, value string) error {
	m[name] = value
	return nil
}

func newCourier(t *testing.T, keys KeyStore) *Courier {
	t.Helper()
	courier, err := NewCourier(t.Context(), keys, "https://site.test", time.Now)
	if err != nil {
		t.Fatal(err)
	}
	courier.pause = 0
	return courier
}

func deviceAt(t *testing.T, endpoint string) request.Device {
	t.Helper()
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return request.Device{Endpoint: endpoint, Key: encoding.EncodeToString(key.PublicKey().Bytes()), Secret: encoding.EncodeToString(make([]byte, 16))}
}

func TestTheKeyOutlivesARestart(t *testing.T) {
	keys := memoryKeys{}
	if first, second := newCourier(t, keys), newCourier(t, keys); first.PublicKey() != second.PublicKey() || first.PublicKey() == "" {
		t.Errorf("keys %q and %q", first.PublicKey(), second.PublicKey())
	}
}

func TestOnlyKnownPushServicesAreAccepted(t *testing.T) {
	courier := newCourier(t, memoryKeys{})
	for endpoint, want := range map[string]bool{
		"https://web.push.apple.com/abc":                 true,
		"https://fcm.googleapis.com/fcm/send/abc":        true,
		"http://fcm.googleapis.com/abc":                  false,
		"https://fcm.googleapis.com:8443/abc":            false,
		"https://evilpush.apple.com/abc":                 false,
		"https://fcm.googleapis.com.example.com/abc":     false,
		"https://shop-api-service.default.svc.cluster/x": false,
	} {
		if got := courier.Accepts(deviceAt(t, endpoint)); got != want {
			t.Errorf("%s: %v", endpoint, got)
		}
	}
	if courier.Accepts(request.Device{Endpoint: "https://web.push.apple.com/abc", Key: "x"}) {
		t.Error("a device without a key was accepted")
	}
}

func TestDeliverSignsForTheServiceOfTheDevice(t *testing.T) {
	courier := newCourier(t, memoryKeys{})
	var seen http.Header
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.Header
		w.WriteHeader(http.StatusCreated)
	}))
	defer server.Close()
	if err := courier.Deliver(t.Context(), deviceAt(t, server.URL+"/x"), request.Push{Title: "Filter", Tag: "request-7"}); err != nil {
		t.Fatal(err)
	}
	if seen.Get("Content-Encoding") != "aes128gcm" || seen.Get("Topic") != "request-7" || seen.Get("TTL") == "" {
		t.Errorf("headers %v", seen)
	}
	pledge := strings.TrimPrefix(strings.Split(seen.Get("Authorization"), ",")[0], "vapid t=")
	parts := strings.Split(pledge, ".")
	var claims struct{ Aud, Sub string }
	if err := json.Unmarshal(decoded(t, parts[1]), &claims); err != nil || claims.Aud != server.URL || claims.Sub != "https://site.test" {
		t.Errorf("claims %+v %v", claims, err)
	}
	public, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), decoded(t, courier.PublicKey()))
	if err != nil {
		t.Fatal(err)
	}
	digest, signature := sha256.Sum256([]byte(parts[0]+"."+parts[1])), decoded(t, parts[2])
	if !ecdsa.Verify(public, digest[:], new(big.Int).SetBytes(signature[:32]), new(big.Int).SetBytes(signature[32:])) {
		t.Error("the signature does not fit the public key")
	}
}

func TestDeliverTriesAgainOnlyWhenItMayHelp(t *testing.T) {
	courier := newCourier(t, memoryKeys{})
	for _, expected := range []struct {
		status, calls int
		gone          bool
	}{{http.StatusServiceUnavailable, attempts, false}, {http.StatusBadRequest, 1, false}, {http.StatusGone, 1, true}} {
		calls := 0
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			calls++
			w.WriteHeader(expected.status)
		}))
		err := courier.Deliver(t.Context(), deviceAt(t, server.URL), request.Push{})
		server.Close()
		if err == nil || calls != expected.calls || errors.Is(err, request.ErrDeviceGone) != expected.gone {
			t.Errorf("%d: %d calls, error %v", expected.status, calls, err)
		}
	}
}
