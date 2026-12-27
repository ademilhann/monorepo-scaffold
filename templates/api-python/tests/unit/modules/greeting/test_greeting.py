from unittest import TestCase

from modules.greeting.domain.greeting import MAX_NAME_LENGTH, GreetingService
from tech.fault import Fault


class WorldAudience:
    def default_name(self) -> str:
        return "World"


class GreetingServiceTest(TestCase):
    service = GreetingService(WorldAudience())

    def test_without_a_name_the_default_audience_is_greeted(self) -> None:
        self.assertEqual("Hello World", self.service.greet("  ").message)

    def test_a_name_is_greeted(self) -> None:
        self.assertEqual("Hello Ada", self.service.greet(" Ada ").message)

    def test_a_name_may_have_fifty_characters(self) -> None:
        self.service.greet("é" * MAX_NAME_LENGTH)
        with self.assertRaisesRegex(Fault, "greeting.name-too-long"):
            self.service.greet("é" * (MAX_NAME_LENGTH + 1))
