"""Validate the supported self-contained 3D Tiles archive without extracting entries."""

import json
import re
import struct
from pathlib import Path
from zipfile import ZIP_STORED, BadZipFile, ZipFile

MAX_FILES = 4096
MAX_MANIFEST = 1024 * 1024
MAX_MEMBER = 64 * 1024 * 1024


class InvalidTilesError(Exception):
    """The input is outside the supported tileset profile."""


def _manifest(raw: bytes) -> set[str]:
    root = json.loads(raw)
    if not isinstance(root, dict) or not isinstance(root.get("root"), dict):
        raise InvalidTilesError
    stack = [root["root"]]
    files = set()
    while stack:
        tile = stack.pop()
        if not isinstance(tile, dict) or not isinstance(tile.get("boundingVolume"), dict):
            raise InvalidTilesError
        children = tile.get("children", [])
        if not isinstance(children, list):
            raise InvalidTilesError
        stack.extend(children)
        if "content" in tile:
            content = tile["content"]
            if not isinstance(content, dict) or not isinstance(content.get("uri"), str):
                raise InvalidTilesError
            files.add(content["uri"])
        if any(key in tile for key in ("contents", "implicitTiling", "extensions")):
            raise InvalidTilesError
    if not files:
        raise InvalidTilesError
    return files


def _glb(data: bytes) -> None:
    if len(data) < 20:
        raise InvalidTilesError
    magic, version, length, size, kind = struct.unpack("<4sIII4s", data[:20])
    if (
        magic != b"glTF"
        or version != 2
        or length != len(data)
        or kind != b"JSON"
        or size > MAX_MANIFEST
    ):
        raise InvalidTilesError
    doc = json.loads(data[20 : 20 + size])
    if not isinstance(doc, dict) or not isinstance(doc.get("asset"), dict):
        raise InvalidTilesError
    for group in ("buffers", "images"):
        items = doc.get(group, [])
        if not isinstance(items, list) or any(
            not isinstance(item, dict) or "uri" in item for item in items
        ):
            raise InvalidTilesError


def validate_archive(path: Path) -> None:
    try:
        with ZipFile(path) as archive:
            items = archive.infolist()
            names = set(archive.namelist())
            if len(items) > MAX_FILES or len(names) != len(items) or "tileset.json" not in names:
                raise InvalidTilesError
            for item in items:
                if (
                    item.compress_type != ZIP_STORED
                    or item.file_size > MAX_MEMBER
                    or item.flag_bits & 1
                ):
                    raise InvalidTilesError
                if item.filename != "tileset.json" and not re.fullmatch(
                    r"([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.glb", item.filename
                ):
                    raise InvalidTilesError
            if archive.getinfo("tileset.json").file_size > MAX_MANIFEST:
                raise InvalidTilesError
            files = _manifest(archive.read("tileset.json"))
            if files != names - {"tileset.json"}:
                raise InvalidTilesError
            for name in files:
                _glb(archive.read(name))
    except (BadZipFile, ValueError, UnicodeError, RecursionError, EOFError) as exc:
        raise InvalidTilesError from exc
