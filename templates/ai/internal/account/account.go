package account

type User struct {
	Name string
}

func Guest() User {
	return User{Name: "Guest"}
}
