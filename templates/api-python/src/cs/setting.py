from collections.abc import Mapping
from dataclasses import dataclass

DEFAULT_PORT = "8080"


@dataclass(frozen=True)
class Settings:
    port: int
    cors_origin: str
    version: str


def settings_from(environment: Mapping[str, str], version: str) -> Settings:
    return Settings(
        port=int(environment.get("PORT") or DEFAULT_PORT),
        cors_origin=environment.get("CORS_ORIGIN", ""),
        version=version,
    )
