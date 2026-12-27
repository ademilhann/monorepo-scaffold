from unittest import TestCase

from tool.text import clean


class TextTest(TestCase):
    def test_one_space_stays_between_words(self) -> None:
        self.assertEqual("Ada Lovelace", clean("  Ada \n Lovelace "))
