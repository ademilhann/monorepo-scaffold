package account

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"strings"
)

const (
	passwordRounds = 600_000
	saltBytes      = 16
	keyBytes       = 32
)

var unknownUserPassword = hashPassword(newToken())

func hashPassword(password string) string {
	salt := make([]byte, saltBytes)
	_, _ = rand.Read(salt)
	return encode(salt) + "$" + encode(derive(password, salt))
}

func passwordMatches(hash, password string) bool {
	saltText, keyText, found := strings.Cut(hash, "$")
	salt, saltErr := base64.RawStdEncoding.DecodeString(saltText)
	key, keyErr := base64.RawStdEncoding.DecodeString(keyText)
	if !found || saltErr != nil || keyErr != nil {
		return false
	}
	return subtle.ConstantTimeCompare(key, derive(password, salt)) == 1
}

func derive(password string, salt []byte) []byte {
	key, err := pbkdf2.Key(sha256.New, password, salt, passwordRounds, keyBytes)
	if err != nil {
		panic(err)
	}
	return key
}

func encode(raw []byte) string {
	return base64.RawStdEncoding.EncodeToString(raw)
}
