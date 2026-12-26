"""Every module the app imports at runtime must be in requirements.txt."""

from __future__ import annotations

import ast
import pathlib
import re

BACKEND = pathlib.Path(__file__).resolve().parents[1]
REQUIREMENTS = BACKEND.parent / "requirements.txt"

#: Standard library modules and the project's own packages.
STDLIB_OR_LOCAL = {
    "__future__", "abc", "base64", "collections", "concurrent", "contextlib", "copy",
    "csv", "dataclasses", "datetime", "decimal", "enum", "functools", "hashlib", "hmac",
    "io", "itertools", "json", "logging", "math", "os", "pathlib", "random", "re",
    "secrets", "shutil", "string", "struct", "subprocess", "sys", "tempfile", "textwrap",
    "threading", "time", "traceback", "typing", "unittest", "urllib", "uuid", "warnings",
    "zoneinfo", "calendar", "ast",
    # the project's own apps and test helpers
    "apps", "core", "config", "tests", "factory", "pytest", "rest_framework",
}


def declared_packages() -> set[str]:
    text = REQUIREMENTS.read_text()
    return {
        re.split(r"[=<>!]", line.strip())[0].lower().replace("_", "-").replace("djangorestframework", "rest-framework")
        for line in text.splitlines()
        if line.strip() and not line.startswith("#")
    }


def imported_roots() -> set[str]:
    roots: set[str] = set()
    for path in BACKEND.rglob("*.py"):
        if "migrations" in path.parts or "__pycache__" in path.parts:
            continue
        tree = ast.parse(path.read_text())
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    roots.add(alias.name.split(".")[0])
            elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
                roots.add(node.module.split(".")[0])
    return roots


def test_every_third_party_import_is_a_declared_dependency():
    """A package used at runtime but missing from requirements.txt only fails in production.

    That is exactly how the authenticator setup broke: the crypto helper imports
    ``cryptography``, the test machine had it, and the deployed image did not.
    """
    declared = declared_packages()
    missing = sorted(
        root for root in imported_roots() - STDLIB_OR_LOCAL
        if root.lower().replace("_", "-") not in declared
    )
    assert missing == [], f"imported but not in requirements.txt: {missing}"
