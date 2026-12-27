from dataclasses import dataclass
from typing import Protocol

from tech.fault import Fault
from tool.text import clean

MAX_NAME_LENGTH = 50


@dataclass(frozen=True)
class Greeting:
    message: str


class AudienceClient(Protocol):
    def default_name(self) -> str: ...


@dataclass(frozen=True)
class GreetingService:
    audience: AudienceClient

    def greet(self, given_name: str) -> Greeting:
        name = clean(given_name) or self.audience.default_name()
        if len(name) > MAX_NAME_LENGTH:
            raise Fault("greeting.name-too-long")
        return Greeting(f"Hello {name}")
