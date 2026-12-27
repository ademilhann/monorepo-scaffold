from collections.abc import Mapping
from dataclasses import dataclass

from cs.setting import Settings
from modules.greeting.domain.greeting import GreetingService


@dataclass(frozen=True)
class HomeResponse:
    greeting: str
    version: str


@dataclass(frozen=True)
class HomeController:
    greetings: GreetingService
    settings: Settings

    def home(self, _query: Mapping[str, str]) -> HomeResponse:
        return HomeResponse(self.greetings.greet("").message, self.settings.version)
