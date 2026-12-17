"""The map is a distinct page in either locale. Legacy snapshots still render."""

import re
from typing import Any

import pytest
from rescuevision_api.jobs.pdf import render


@pytest.mark.parametrize("locale", ["ar", "en"])
def test_map_page_is_optional(locale: str) -> None:
    document: dict[str, Any] = {
        "title": "Coverage",
        "status": "DRAFT",
        "disclaimer": "Review",
        "commentary": None,
        "stats_snapshot": {},
    }
    pattern = rb"/Type\s*/Page\b"
    assert len(re.findall(pattern, render(document, locale))) == 1
    document["stats_snapshot"]["coverage_map"] = {
        "west": 31.2,
        "south": 30.0,
        "step": 0.01,
        "cells": [{"x": 7, "y": 0, "reviewed": 1, "total": 2}],
    }
    assert len(re.findall(pattern, render(document, locale))) == 2
