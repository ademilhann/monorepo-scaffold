from collections.abc import Mapping
from dataclasses import dataclass

from modules.greeting.rest.dto.resp.read_greeting_response import ReadGreetingResponse
from modules.greeting.rest.manager.greeting_manager import GreetingManager


@dataclass(frozen=True)
class GreetingController:
    manager: GreetingManager

    def read(self, query: Mapping[str, str]) -> ReadGreetingResponse:
        return self.manager.read(query.get("name", ""))
