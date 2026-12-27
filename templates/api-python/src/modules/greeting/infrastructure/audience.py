from iam.user import GUEST


class GuestAudience:
    def default_name(self) -> str:
        return GUEST.name
