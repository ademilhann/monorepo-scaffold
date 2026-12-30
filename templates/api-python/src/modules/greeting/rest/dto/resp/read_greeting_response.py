from dataclasses import dataclass


@dataclass(frozen=True)
class ReadGreetingResponse:
    message: str
