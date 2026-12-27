import ast
import sys
from collections.abc import Callable, Iterator
from pathlib import Path
from unittest import TestCase

SOURCE = Path(__file__).parents[2] / "src"

ALLOWED: dict[str, set[str]] = {
    "tech": set(),
    "tool": {"tech"},
    "cs": {"tech", "tool"},
    "iam": {"tech", "tool"},
    "modules": {"tech", "tool", "cs", "iam"},
    "api": {"tech", "tool", "cs", "iam", "modules"},
    "bff": {"tech", "tool", "cs", "iam", "modules"},
}
SLICED = {"cs", "iam", "modules"}
RINGS = {*ALLOWED, "di"}


def imports_of(file: Path) -> Iterator[str]:
    for node in ast.walk(ast.parse(file.read_text())):
        if isinstance(node, ast.Import):
            yield from (alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            yield node.module


def ring(module: str) -> str:
    return module.split(".")[0]


def slice_of(module: str) -> str:
    return ".".join(module.split(".")[:2])


class ArchitectureTest(TestCase):
    def violations(self, is_allowed: Callable[[str, str], bool]) -> list[str]:
        modules = {
            ".".join(file.relative_to(SOURCE).with_suffix("").parts): file
            for file in SOURCE.rglob("*.py")
            if file.parent != SOURCE
        }
        self.assertTrue(modules, "no module was found")
        return [
            f"{module} must not import {used}"
            for module, file in modules.items()
            for used in imports_of(file)
            if not is_allowed(module, used)
        ]

    def test_dependencies_point_inward(self) -> None:
        def inward(module: str, used: str) -> bool:
            return (
                ring(used) not in RINGS
                or ring(module) in (ring(used), "di")
                or ring(used) in ALLOWED[ring(module)]
            )

        self.assertEqual([], self.violations(inward))

    def test_slices_do_not_reach_into_each_other(self) -> None:
        def separate(module: str, used: str) -> bool:
            same_ring = ring(module) == ring(used) and ring(module) in SLICED
            return not same_ring or slice_of(module) == slice_of(used)

        self.assertEqual([], self.violations(separate))

    def test_a_domain_names_no_framework_no_infrastructure_and_no_rest_type(self) -> None:
        def pure(module: str, used: str) -> bool:
            if ".domain." not in module:
                return True
            outer = ".infrastructure" in used or ".rest" in used
            return not outer and (ring(used) in RINGS or ring(used) in sys.stdlib_module_names)

        self.assertEqual([], self.violations(pure))
