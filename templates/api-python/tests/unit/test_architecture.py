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
UNKNOWN_TO: dict[str, set[str]] = {
    "domain": {"infrastructure", "rest", "listener", "job"},
    "infrastructure": {"rest", "listener", "job"},
    "rest": {"infrastructure", "listener", "job"},
}
HOMES = {
    "_command_handler": ".domain.command.handler.",
    "_command": ".domain.command.",
    "_repo": ".domain.repo.",
    "_criteria": ".domain.repo.criteria.",
    "_query_service": ".domain.service.",
    "_client": ".domain.client.",
    "_dao": ".infrastructure.",
    "_client_impl": ".infrastructure.client.",
    "_controller": ".rest.controller.",
    "_manager": ".rest.manager.",
    "_req": ".rest.dto.req.",
    "_response": ".rest.dto.resp.",
    "_converter": ".rest.dto.converter.",
    "_listener": ".listener.",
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


def layer(module: str) -> str:
    return module.split(".")[2] if ring(module) == "modules" else ""


def is_bridge(module: str, used: str) -> bool:
    through_client = ".infrastructure.client." in module and layer(used) == "domain"
    through_message = layer(module) == "listener" and ".domain.event." in used
    return through_client or through_message


def source_modules() -> dict[str, Path]:
    return {
        ".".join(file.relative_to(SOURCE).with_suffix("").parts): file
        for file in SOURCE.rglob("*.py")
        if file.parent != SOURCE
    }


class ArchitectureTest(TestCase):
    def violations(self, is_allowed: Callable[[str, str], bool]) -> list[str]:
        modules = source_modules()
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

    def test_slices_reach_each_other_through_a_client_or_a_message_only(self) -> None:
        def separate(module: str, used: str) -> bool:
            same_ring = ring(module) == ring(used) and ring(module) in SLICED
            return not same_ring or slice_of(module) == slice_of(used) or is_bridge(module, used)

        self.assertEqual([], self.violations(separate))

    def test_the_layers_of_a_slice_stay_apart(self) -> None:
        def apart(module: str, used: str) -> bool:
            return layer(used) not in UNKNOWN_TO.get(layer(module), set())

        self.assertEqual([], self.violations(apart))

    def test_a_controller_only_knows_its_manager(self) -> None:
        def thin(module: str, used: str) -> bool:
            return ".rest.controller." not in module or layer(used) != "domain"

        self.assertEqual([], self.violations(thin))

    def test_a_screen_of_the_bff_reads_services_and_never_the_persistence(self) -> None:
        def reading(module: str, used: str) -> bool:
            return ring(module) != "bff" or not (layer(used) == "infrastructure" or ".domain.repo" in used)

        self.assertEqual([], self.violations(reading))

    def test_the_name_of_a_file_says_where_it_lives(self) -> None:
        misplaced = [
            f"{module} belongs in {home}"
            for module in source_modules()
            for ending, home in HOMES.items()
            if ring(module) == "modules" and module.endswith(ending) and home not in module
        ]
        self.assertEqual([], misplaced)

    def test_a_domain_names_no_framework(self) -> None:
        def pure(module: str, used: str) -> bool:
            return layer(module) != "domain" or ring(used) in RINGS or ring(used) in sys.stdlib_module_names

        self.assertEqual([], self.violations(pure))
