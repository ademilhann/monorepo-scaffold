from unittest import TestCase

from cs.setting import settings_from


class SettingTest(TestCase):
    def test_the_port_has_a_default(self) -> None:
        self.assertEqual(8080, settings_from({}, "1.0.0").port)

    def test_the_environment_wins(self) -> None:
        self.assertEqual(9080, settings_from({"PORT": "9080"}, "1.0.0").port)
