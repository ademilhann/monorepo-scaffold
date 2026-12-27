package user

type User struct {
	Name string
}

func Guest() User {
	return User{Name: "World"}
}
