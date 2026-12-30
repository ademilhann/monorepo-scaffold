from iam.user import GUEST
from modules.greeting.domain.client.audience_client import AudienceClient


class AudienceClientImpl(AudienceClient):
    def default_name(self) -> str:
        return GUEST.name
