from dataclasses import dataclass

from tech.fault import Fault
from tool.text import clean

MAX_NAME_LENGTH = 50


@dataclass(frozen=True)
class GreetingName:
    value: str

    @staticmethod
    def of(text: str) -> "GreetingName":
        name = clean(text)
        if len(name) > MAX_NAME_LENGTH:
            raise Fault("greeting.name-too-long")
        return GreetingName(name)

    @property
    def is_empty(self) -> bool:
        return not self.value
