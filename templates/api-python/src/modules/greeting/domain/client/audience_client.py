from typing import Protocol


class AudienceClient(Protocol):
    def default_name(self) -> str: ...
