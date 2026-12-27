package github

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const (
	apiVersion    = "2022-11-28"
	clockSkew     = time.Minute
	assertionLife = 9 * time.Minute
	maxResponse   = 8 << 20
)

type permissions map[string]string

var (
	reading    = permissions{"contents": "read"}
	publishing = permissions{"contents": "write", "pull_requests": "write"}
	following  = permissions{"pull_requests": "read"}
)

type app struct {
	id         string
	key        *rsa.PrivateKey
	owner      string
	repository string
	apiURL     string
	http       *http.Client
	now        func() time.Time
}

func parseKey(text string) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode([]byte(text))
	if block == nil {
		return nil, errors.New("the GitHub App key is not a PEM file")
	}
	if key, err := x509.ParsePKCS1PrivateKey(block.Bytes); err == nil {
		return key, nil
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, errors.New("the GitHub App key can not be read")
	}
	key, isRSA := parsed.(*rsa.PrivateKey)
	if !isRSA {
		return nil, errors.New("the GitHub App key is not an RSA key")
	}
	return key, nil
}

func (a *app) assertion() (string, error) {
	claims, err := json.Marshal(map[string]any{
		"iss": a.id, "iat": a.now().Add(-clockSkew).Unix(), "exp": a.now().Add(assertionLife).Unix(),
	})
	if err != nil {
		return "", err
	}
	encode := base64.RawURLEncoding.EncodeToString
	unsigned := encode([]byte(`{"alg":"RS256","typ":"JWT"}`)) + "." + encode(claims)
	sum := sha256.Sum256([]byte(unsigned))
	signature, err := rsa.SignPKCS1v15(rand.Reader, a.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", err
	}
	return unsigned + "." + encode(signature), nil
}

func (a *app) token(ctx context.Context, wanted permissions) (string, error) {
	assertion, err := a.assertion()
	if err != nil {
		return "", err
	}
	var installation struct{ ID int64 }
	if err := a.call(ctx, assertion, http.MethodGet, a.repoPath("/installation"), nil, &installation); err != nil {
		return "", err
	}
	var minted struct{ Token string }
	err = a.call(ctx, assertion, http.MethodPost, fmt.Sprintf("/app/installations/%d/access_tokens", installation.ID),
		map[string]any{"repositories": []string{a.repository}, "permissions": wanted}, &minted)
	if err == nil && minted.Token == "" {
		return "", errors.New("GitHub answered without a token")
	}
	return minted.Token, err
}

func (a *app) repoPath(rest string) string {
	return "/repos/" + a.owner + "/" + a.repository + rest
}

func (a *app) call(ctx context.Context, token, method, path string, body, into any) error {
	var payload io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return err
		}
		payload = bytes.NewReader(raw)
	}
	request, err := http.NewRequestWithContext(ctx, method, a.apiURL+path, payload)
	if err != nil {
		return err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Accept", "application/vnd.github+json")
	request.Header.Set("X-GitHub-Api-Version", apiVersion)
	response, err := a.http.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(response.Body, maxResponse))
	if err != nil {
		return err
	}
	if response.StatusCode >= http.StatusBadRequest {
		var problem struct{ Message string }
		_ = json.Unmarshal(raw, &problem)
		return fmt.Errorf("GitHub answered %d to %s %s: %s", response.StatusCode, method, strings.SplitN(path, "?", 2)[0], problem.Message)
	}
	if into == nil {
		return nil
	}
	return json.Unmarshal(raw, into)
}
