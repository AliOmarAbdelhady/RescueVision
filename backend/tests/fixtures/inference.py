"""In-process C3 service used only by tests."""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
from rescuevision_api.jobs import ai

CONTRACT = Path(__file__).resolve().parents[3] / "contracts" / "ai"


def golden() -> ai.Inference:
    return ai.Inference.model_validate_json((CONTRACT / "damage.json").read_bytes())


@dataclass(slots=True)
class InferenceService:
    statuses: list[int] = field(default_factory=list)
    requests: list[ai.Inference] = field(default_factory=list)
    changes: dict[str, Any] = field(default_factory=dict)

    def __call__(self, request: httpx.Request) -> httpx.Response:
        payload = ai.Inference.model_validate_json(request.content)
        self.requests.append(payload)
        if self.statuses:
            return httpx.Response(self.statuses.pop(0))
        row: dict[str, object] = {
            "kind": "damage",
            "confidence": 0.8,
            "grade": "MAJOR",
            "probabilities": [0.05, 0.1, 0.8, 0.05],
            "bbox": [0.1, 0.2, 0.8, 0.9],
        }
        if request.url.host == "ai-vision":
            row = {
                "kind": "person",
                "visibility": "PARTIAL",
                "posture": "UNKNOWN",
                "lat": 30.045,
                "lon": 31.235,
                "error_m": 5,
                "confidence": 0.7,
                "bbox": [0.1, 0.2, 0.3, 0.4],
                "track": 4,
            }
        elif request.url.host == "ai-embed":
            row = {"kind": "embedding", "confidence": 1, "vector": [0.01] * 768}
        return httpx.Response(
            200,
            json={
                "job_id": str(payload.job_id),
                "tile_id": str(payload.tile_id),
                "provenance": {
                    "model": payload.model,
                    "version": payload.model_version,
                    "digest": payload.model_digest,
                    "latency_ms": 1,
                },
                "results": [row],
                **self.changes,
            },
        )
