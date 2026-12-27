package infrastructure

import "ms-api/internal/iam/user"

type GuestAudience struct{}

func (GuestAudience) DefaultName() string {
	return user.Guest().Name
}
