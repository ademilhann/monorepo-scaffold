from dataclasses import dataclass

from modules.greeting.domain.greeting_name import GreetingName


@dataclass(frozen=True)
class Greeting:
    message: str

    @staticmethod
    def to(name: GreetingName) -> "Greeting":
        return Greeting(f"Hello {name.value}")
