"""3D Tiles products use a self-contained manifest and embedded GLB resources."""

import json
import struct
from pathlib import Path
from zipfile import ZipFile

import pytest
from rescuevision_api.jobs.tiles import InvalidTilesError, validate_archive


def _archive(path: Path, name: str, resources: list[dict[str, str]]) -> None:
    body = json.dumps({"asset": {"version": "2.0"}, "buffers": resources}).encode()
    header = struct.pack("<4sIII4s", b"glTF", 2, len(body) + 20, len(body), b"JSON")
    with ZipFile(path, "w") as archive:
        archive.writestr(
            "tileset.json",
            json.dumps(
                {"root": {"boundingVolume": {"sphere": [0, 0, 0, 1]}, "content": {"uri": name}}}
            ),
        )
        archive.writestr(name, header + body)


def test_nested_self_contained_tiles(tmp_path: Path) -> None:
    path = tmp_path / "tiles.zip"
    _archive(path, "tiles/1.glb", [])
    validate_archive(path)
    assert list(tmp_path.iterdir()) == [path]


@pytest.mark.parametrize(
    "name", ["../outside.glb", "/outside.glb", "https://example.org/tile.glb", "tiles/example.gltf"]
)
def test_tile_must_be_a_local_glb(tmp_path: Path, name: str) -> None:
    path = tmp_path / "tiles.zip"
    _archive(path, name, [])
    with pytest.raises(InvalidTilesError):
        validate_archive(path)


def test_glb_cannot_request_external_buffers(tmp_path: Path) -> None:
    path = tmp_path / "tiles.zip"
    _archive(path, "1.glb", [{"uri": "https://example.org/buffer"}])
    with pytest.raises(InvalidTilesError):
        validate_archive(path)
