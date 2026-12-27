package push

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"math/big"
	"time"
)

const (
	keyName     = "push"
	pledgeLife  = 12 * time.Hour
	numberBytes = 32
)

type KeyStore interface {
	SecretKey(ctx context.Context, name string) (string, error)
	SaveSecretKey(ctx context.Context, name, value string) error
}

type identity struct {
	private *ecdsa.PrivateKey
	public  string
}

func loadIdentity(ctx context.Context, keys KeyStore) (identity, error) {
	saved, err := keys.SecretKey(ctx, keyName)
	if err != nil {
		return identity{}, err
	}
	if saved == "" {
		return newIdentity(ctx, keys)
	}
	raw, err := encoding.DecodeString(saved)
	if err != nil {
		return identity{}, err
	}
	private, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	if err != nil {
		return identity{}, err
	}
	return identityOf(private)
}

func newIdentity(ctx context.Context, keys KeyStore) (identity, error) {
	private, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return identity{}, err
	}
	raw, err := private.Bytes()
	if err != nil {
		return identity{}, err
	}
	if err := keys.SaveSecretKey(ctx, keyName, encoding.EncodeToString(raw)); err != nil {
		return identity{}, err
	}
	return identityOf(private)
}

func identityOf(private *ecdsa.PrivateKey) (identity, error) {
	public, err := private.PublicKey.Bytes()
	return identity{private: private, public: encoding.EncodeToString(public)}, err
}

func (i identity) pledge(audience, contact string, now time.Time) (string, error) {
	header, err := json.Marshal(map[string]string{"typ": "JWT", "alg": "ES256"})
	if err != nil {
		return "", err
	}
	claims, err := json.Marshal(map[string]any{"aud": audience, "exp": now.Add(pledgeLife).Unix(), "sub": contact})
	if err != nil {
		return "", err
	}
	content := encoding.EncodeToString(header) + "." + encoding.EncodeToString(claims)
	digest := sha256.Sum256([]byte(content))
	r, s, err := ecdsa.Sign(rand.Reader, i.private, digest[:])
	if err != nil {
		return "", err
	}
	return "vapid t=" + content + "." + encoding.EncodeToString(joined(r, s)) + ", k=" + i.public, nil
}

func joined(r, s *big.Int) []byte {
	signature := make([]byte, 2*numberBytes)
	r.FillBytes(signature[:numberBytes])
	s.FillBytes(signature[numberBytes:])
	return signature
}
