from api.wsgi import Application
from bff.home import HomeController
from cs.setting import Settings
from modules.greeting.domain.greeting import GreetingService
from modules.greeting.infrastructure.audience import GuestAudience
from modules.greeting.rest.controller import GreetingController


def application(settings: Settings) -> Application:
    greetings = GreetingService(GuestAudience())
    return Application(
        routes={
            "GET /api/v1/greetings": GreetingController(greetings).greet,
            "GET /bff/v1/home": HomeController(greetings, settings).home,
        },
        cors_origin=settings.cors_origin,
    )
