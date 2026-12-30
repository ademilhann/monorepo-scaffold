from collections.abc import Mapping
from dataclasses import dataclass

from cs.setting import Settings
from modules.greeting.domain.service.greeting_query_service import GreetingQueryService


@dataclass(frozen=True)
class HomeResponse:
    greeting: str
    version: str


@dataclass(frozen=True)
class HomeController:
    greetings: GreetingQueryService
    settings: Settings

    def home(self, _query: Mapping[str, str]) -> HomeResponse:
        return HomeResponse(self.greetings.greet("").message, self.settings.version)
