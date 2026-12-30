package domain

type Greeting struct {
	Message string
}

func Greet(name Name) Greeting {
	return Greeting{Message: "Hello " + name.value}
}
