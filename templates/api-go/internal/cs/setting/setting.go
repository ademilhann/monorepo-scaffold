package setting

const defaultPort = "8080"

type Settings struct {
	Port       string
	CorsOrigin string
	Version    string
}

func FromEnvironment(read func(string) string, version string) Settings {
	return Settings{
		Port:       orDefault(read("PORT"), defaultPort),
		CorsOrigin: read("CORS_ORIGIN"),
		Version:    version,
	}
}

func orDefault(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}
