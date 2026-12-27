package fault

type Fault struct {
	Code string
}

func New(code string) Fault {
	return Fault{Code: code}
}

func (f Fault) Error() string {
	return f.Code
}
