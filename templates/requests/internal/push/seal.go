package push

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
)

const (
	saltLength   = 16
	keyLength    = 16
	nonceLength  = 12
	secretLength = 32
	recordSize   = 4096
	lastRecord   = 2
)

var encoding = base64.RawURLEncoding

func seal(message []byte, deviceKey *ecdh.PublicKey, deviceSecret []byte, sender *ecdh.PrivateKey, salt []byte) ([]byte, error) {
	shared, err := sender.ECDH(deviceKey)
	if err != nil {
		return nil, err
	}
	senderKey := sender.PublicKey().Bytes()
	purpose := "WebPush: info\x00" + string(deviceKey.Bytes()) + string(senderKey)
	secret, err := hkdf.Key(sha256.New, shared, deviceSecret, purpose, secretLength)
	if err != nil {
		return nil, err
	}
	key, err := hkdf.Key(sha256.New, secret, salt, "Content-Encoding: aes128gcm\x00", keyLength)
	if err != nil {
		return nil, err
	}
	nonce, err := hkdf.Key(sha256.New, secret, salt, "Content-Encoding: nonce\x00", nonceLength)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	box, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	sealed := append([]byte{}, salt...)
	sealed = binary.BigEndian.AppendUint32(sealed, recordSize)
	sealed = append(sealed, byte(len(senderKey)))
	sealed = append(sealed, senderKey...)
	return box.Seal(sealed, nonce, append(append([]byte{}, message...), lastRecord), nil), nil
}
