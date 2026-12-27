from collections.abc import Mapping
from dataclasses import dataclass

from modules.greeting.domain.greeting import Greeting, GreetingService


@dataclass(frozen=True)
class GreetingController:
    service: GreetingService

    def greet(self, query: Mapping[str, str]) -> Greeting:
        return self.service.greet(query.get("name", ""))
