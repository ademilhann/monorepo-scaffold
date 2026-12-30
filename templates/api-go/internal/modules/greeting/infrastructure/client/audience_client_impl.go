package client

import "sf-api/internal/iam/user"

type AudienceClientImpl struct{}

func (AudienceClientImpl) DefaultName() string {
	return user.Guest().Name
}
