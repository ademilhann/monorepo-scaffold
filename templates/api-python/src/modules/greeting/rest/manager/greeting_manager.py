from dataclasses import dataclass

from modules.greeting.domain.service.greeting_query_service import GreetingQueryService
from modules.greeting.rest.dto.converter.greeting_resp_converter import to_read_greeting_response
from modules.greeting.rest.dto.resp.read_greeting_response import ReadGreetingResponse


@dataclass(frozen=True)
class GreetingManager:
    greetings: GreetingQueryService

    def read(self, name: str) -> ReadGreetingResponse:
        return to_read_greeting_response(self.greetings.greet(name))
