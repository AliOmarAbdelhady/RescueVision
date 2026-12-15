"""The OpenAPI contract (rule C1): generated from the code, committed as
``contracts/openapi.json``, and the only source the web and mobile clients
are generated from.

    uv run rescuevision-openapi ../contracts/openapi.json           # write
    uv run rescuevision-openapi --check ../contracts/openapi.json   # drift gate
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from fastapi import FastAPI

from rescuevision_api.main import build_routes


def document(app: FastAPI | None = None) -> dict[str, Any]:
    """The OpenAPI document of ``app``, by default the API's own routes."""
    return (app or build_routes()).openapi()


def render(doc: dict[str, Any]) -> str:
    """One stable text form, so the committed file changes only when the contract does."""
    return json.dumps(doc, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="rescuevision-openapi",
        description="Write the OpenAPI contract, or check that the committed one matches the code.",
    )
    parser.add_argument(
        "path", type=Path, help="the contract file, normally ../contracts/openapi.json"
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="do not write; exit 1 if the file differs from the code",
    )
    args = parser.parse_args(argv)
    path: Path = args.path
    expected = render(document())

    if not args.check:
        path.write_text(expected, encoding="utf-8")
        sys.stdout.write(f"wrote {path}\n")
        return 0
    try:
        committed = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        sys.stderr.write(f"{path} is missing. Run: uv run rescuevision-openapi {path}\n")
        return 1
    if committed != expected:
        sys.stderr.write(
            f"{path} differs from the code (rule C1). Regenerate it with "
            f"`uv run rescuevision-openapi {path}` and commit the result.\n"
        )
        return 1
    sys.stdout.write(f"{path} matches the code\n")
    return 0
