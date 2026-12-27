package account

import (
	"sync"
	"time"
)

const (
	triesPerAddress = 5
	triesPerLogin   = 50
	triesWindow     = 15 * time.Minute
	maxTracked      = 10_000
)

type tries struct {
	count int
	since time.Time
}

type attempts struct {
	mu   sync.Mutex
	seen map[string]tries
}

func newAttempts() *attempts {
	return &attempts{seen: map[string]tries{}}
}

func (a *attempts) allowed(login, address string, now time.Time) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.count(addressKey(login, address), now) < triesPerAddress && a.count(login, now) < triesPerLogin
}

func (a *attempts) failed(login, address string, now time.Time) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.seen) >= maxTracked {
		a.forgetOld(now)
	}
	for _, key := range []string{addressKey(login, address), login} {
		if a.count(key, now) == 0 {
			a.seen[key] = tries{since: now}
		}
		entry := a.seen[key]
		entry.count++
		a.seen[key] = entry
	}
}

func (a *attempts) succeeded(login, address string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.seen, addressKey(login, address))
}

func (a *attempts) count(key string, now time.Time) int {
	entry := a.seen[key]
	if now.Sub(entry.since) >= triesWindow {
		return 0
	}
	return entry.count
}

func (a *attempts) forgetOld(now time.Time) {
	for key, entry := range a.seen {
		if now.Sub(entry.since) >= triesWindow {
			delete(a.seen, key)
		}
	}
}

func addressKey(login, address string) string {
	return login + "\n" + address
}
