"""Every error code the backend can raise has an Arabic sentence.

The interface translates by code and never shows the server's English message,
which is the right design. The cost of it is that a code with no entry in the
map silently degrades to a generic sentence, and nobody notices until a person
reads something unhelpful at the worst moment. This test walks the backend's own
source for codes and fails when one is missing from the frontend map.
"""

from __future__ import annotations

import io
import re
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
REPO = BACKEND.parent
MAP_FILE = REPO / "frontend" / "lib" / "errors.ts"

CODE_PATTERN = re.compile(r'code="([a-z_]+)"')
MAP_PATTERN = re.compile(r"^\s{2}([a-z_]+):", re.M)


def backend_codes() -> set[str]:
    codes: set[str] = set()
    for path in list(BACKEND.glob("apps/**/*.py")) + list(BACKEND.glob("core/*.py")):
        if "migrations" in path.parts:
            continue
        codes.update(CODE_PATTERN.findall(io.open(path, encoding="utf-8").read()))
    return codes


def mapped_codes() -> set[str]:
    return set(MAP_PATTERN.findall(io.open(MAP_FILE, encoding="utf-8").read()))


def test_every_backend_code_has_an_arabic_sentence():
    missing = sorted(backend_codes() - mapped_codes())
    assert missing == [], f"no Arabic sentence for: {', '.join(missing)}"
