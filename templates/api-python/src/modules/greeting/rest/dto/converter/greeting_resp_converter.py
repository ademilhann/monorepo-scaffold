from modules.greeting.domain.greeting import Greeting
from modules.greeting.rest.dto.resp.read_greeting_response import ReadGreetingResponse


def to_read_greeting_response(greeting: Greeting) -> ReadGreetingResponse:
    return ReadGreetingResponse(greeting.message)
