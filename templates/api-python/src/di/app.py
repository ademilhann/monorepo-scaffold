from api.wsgi import Application
from bff.home import HomeController
from cs.setting import Settings
from modules.greeting.domain.service.greeting_query_service import GreetingQueryService
from modules.greeting.infrastructure.client.audience_client_impl import AudienceClientImpl
from modules.greeting.rest.controller.greeting_controller import GreetingController
from modules.greeting.rest.manager.greeting_manager import GreetingManager


def application(settings: Settings) -> Application:
    greetings = GreetingQueryService(AudienceClientImpl())
    return Application(
        routes={
            "GET /api/v1/greetings": GreetingController(GreetingManager(greetings)).read,
            "GET /bff/v1/home": HomeController(greetings, settings).home,
        },
        cors_origin=settings.cors_origin,
    )
