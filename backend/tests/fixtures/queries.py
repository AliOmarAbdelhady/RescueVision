"""Bound the SQL cost of a complete request, including authentication (B9)."""

from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass

from sqlalchemy import Engine, event


@dataclass
class QueryCount:
    total: int = 0

    def record(self, *_args: object) -> None:
        self.total += 1


@contextmanager
def count_queries() -> Iterator[QueryCount]:
    """Listen only around the request. Never retain SQL or parameter values."""
    count = QueryCount()
    event.listen(Engine, "before_cursor_execute", count.record)
    try:
        yield count
    finally:
        event.remove(Engine, "before_cursor_execute", count.record)
