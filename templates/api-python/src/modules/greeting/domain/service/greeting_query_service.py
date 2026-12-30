from dataclasses import dataclass

from modules.greeting.domain.client.audience_client import AudienceClient
from modules.greeting.domain.greeting import Greeting
from modules.greeting.domain.greeting_name import GreetingName


@dataclass(frozen=True)
class GreetingQueryService:
    audience: AudienceClient

    def greet(self, given_name: str) -> Greeting:
        name = GreetingName.of(given_name)
        return Greeting.to(GreetingName.of(self.audience.default_name()) if name.is_empty else name)
