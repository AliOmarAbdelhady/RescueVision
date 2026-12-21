"""Repeatable variety for made-up data: the same seed always gives the same demo."""

import hashlib
from collections.abc import Sequence


class Dice:
    def __init__(self, seed: str) -> None:
        self.seed, self.rolls = seed, 0

    def share(self) -> float:
        """The next number from 0 up to, but not including, 1."""
        self.rolls += 1
        drawn = hashlib.sha256(f"{self.seed}:{self.rolls}".encode()).digest()
        return int.from_bytes(drawn[:6]) / 2**48

    def between(self, low: float, high: float) -> float:
        return low + (high - low) * self.share()

    def whole(self, low: int, high: int) -> int:
        """A whole number, both ends included."""
        return low + int((high - low + 1) * self.share())

    def pick[T](self, choices: Sequence[T]) -> T:
        return choices[int(len(choices) * self.share())]
