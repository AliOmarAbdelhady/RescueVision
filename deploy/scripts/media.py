"""Turn the film, the slides and the report in docs/ into files a phone can open.

Runs in the image from deploy/Media.Dockerfile, without a network. Each result goes to
/out/<kind>/<hash of its source>/ and /out/<kind>/current.json names the newest one, so
a page that is open keeps working while a new version is made.
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import zipfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

DOCS = Path("/docs")
OUT = Path("/out")
DECK = DOCS / "presentation/RescueVision-Presentation.pptx"
FILM = DOCS / "presentation/RescueVision-Film.mp4"  # optional; without it, the film inside the deck
REPORT = DOCS / "documentation/main/Project 1 Docs.docx"
KEPT = 2  # versions per kind
# Name, height, quality, highest video rate and sound rate.
SIZES = [
    ("1080", 1080, 20, "6500k", "160k"),
    ("720", 720, 21, "3000k", "128k"),
    ("480", 480, 23, "1200k", "96k"),
]


def run(*command: object) -> str:
    done = subprocess.run([str(part) for part in command], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"{command[0]}: {done.stderr[-2000:]}")
    return done.stdout


def pdf(source: Path, folder: Path, name: str) -> Path:
    run("soffice", "--headless", "--norestore", "--convert-to", "pdf", "--outdir", folder, source)
    made = folder / (source.stem + ".pdf")
    if not made.exists():
        raise RuntimeError(f"{source.name}: no PDF was made")
    return made.rename(folder / name)


def film_source() -> Path:
    if FILM.exists():
        return FILM
    with zipfile.ZipFile(DECK) as deck:
        clips = [item for item in deck.infolist() if item.filename.endswith(".mp4")]
        if not clips:
            raise RuntimeError("the deck has no film")
        target = Path("/tmp/film.mp4")
        with (
            deck.open(max(clips, key=lambda item: item.file_size)) as inside,
            target.open("wb") as out,
        ):
            shutil.copyfileobj(inside, out)
    return target


def film(source: Path, folder: Path, address: str) -> dict[str, Any]:
    """Three sizes in four-second pieces: the player picks what the connection can carry."""
    split = f"[0:v]split={len(SIZES)}" + "".join(f"[s{i}]" for i in range(len(SIZES)))
    scale = [f"[s{i}]scale=-2:{size[1]},format=yuv420p[v{i}]" for i, size in enumerate(SIZES)]
    command: list[object] = [
        "ffmpeg",
        "-nostdin",
        "-y",
        "-i",
        source,
        "-filter_complex",
        ";".join([split, *scale]),
    ]
    for i, (_, _, quality, rate, sound) in enumerate(SIZES):
        command += [
            "-map",
            f"[v{i}]",
            "-map",
            "0:a:0",
            f"-crf:v:{i}",
            quality,
            f"-maxrate:v:{i}",
            rate,
        ]
        command += [f"-bufsize:v:{i}", f"{int(rate[:-1]) * 2}k", f"-b:a:{i}", sound]
    command += [
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-profile:v",
        "high",
        "-c:a",
        "aac",
        "-ac",
        "2",
    ]
    # The same cut points in every size, so changing size is not visible.
    command += ["-force_key_frames", "expr:gte(t,n_forced*2)", "-sc_threshold", "0"]
    command += [
        "-f",
        "hls",
        "-hls_time",
        "4",
        "-hls_playlist_type",
        "vod",
        "-hls_segment_type",
        "fmp4",
    ]
    command += ["-hls_flags", "independent_segments", "-master_pl_name", "film.m3u8"]
    command += [
        "-var_stream_map",
        " ".join(f"v:{i},a:{i},name:{size[0]}" for i, size in enumerate(SIZES)),
    ]
    command += ["-hls_segment_filename", folder / "%v/%03d.m4s", folder / "%v/index.m3u8"]
    run(*command)
    whole = folder / "RescueVision-Film.mp4"
    run(
        "ffmpeg",
        "-nostdin",
        "-y",
        "-i",
        source,
        "-map",
        "0:v:0",
        "-map",
        "0:a:0",
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        whole,
    )
    run(
        "ffmpeg",
        "-nostdin",
        "-y",
        "-ss",
        "3",
        "-i",
        source,
        "-vf",
        "thumbnail=300,scale=1280:-2",
        "-frames:v",
        "1",
        "-c:v",
        "libwebp",
        "-quality",
        "82",
        folder / "poster.webp",
    )
    seconds = float(
        run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source)
    )
    return {
        "stream": f"{address}/film.m3u8",
        "url": f"{address}/{whole.name}",
        "bytes": whole.stat().st_size,
        "poster": f"{address}/poster.webp",
        "seconds": round(seconds),
    }


def slides(source: Path, folder: Path, address: str) -> dict[str, Any]:
    deck = shutil.copy(source, folder / "RescueVision-Presentation.pptx")
    paper = pdf(source, folder, "RescueVision-Presentation.pdf")
    run("pdftoppm", "-png", "-scale-to-x", "1920", "-scale-to-y", "-1", paper, "/tmp/slide")
    pages = sorted(Path("/tmp").glob("slide-*.png"))
    for number, page in enumerate(pages, 1):
        run("cwebp", "-quiet", "-q", "84", page, "-o", folder / f"{number}.webp")
        run(
            "cwebp",
            "-quiet",
            "-q",
            "80",
            "-resize",
            "960",
            "0",
            page,
            "-o",
            folder / f"{number}-small.webp",
        )
        page.unlink()
    if not pages:
        raise RuntimeError("no slide was drawn")
    return {
        "count": len(pages),
        "base": address,
        "url": f"{address}/{Path(deck).name}",
        "bytes": Path(deck).stat().st_size,
        "pdf": f"{address}/{paper.name}",
        "pdf_bytes": paper.stat().st_size,
    }


def report(source: Path, folder: Path, address: str) -> dict[str, Any]:
    book = shutil.copy(source, folder / "RescueVision-Report.docx")
    paper = pdf(source, folder, "RescueVision-Report.pdf")
    return {
        "url": f"{address}/{Path(book).name}",
        "bytes": Path(book).stat().st_size,
        "pdf": f"{address}/{paper.name}",
        "pdf_bytes": paper.stat().st_size,
    }


def publish(kind: str, source: Path, make: Callable[[Path, Path, str], dict[str, Any]]) -> None:
    digest = hashlib.sha256(Path(__file__).read_bytes())
    with source.open("rb") as stream:
        digest.update(hashlib.file_digest(stream, "sha256").digest())
    name = digest.hexdigest()[:16]
    home = OUT / kind
    if (home / name).is_dir():
        print(f"{kind}: unchanged", flush=True)
        return
    home.mkdir(parents=True, exist_ok=True)
    draft = home / ".draft"
    shutil.rmtree(draft, ignore_errors=True)
    draft.mkdir()
    facts = make(source, draft, f"/get/{kind}/{name}")
    draft.rename(home / name)
    current = home / ".current"
    current.write_text(json.dumps({**facts, "updated": time.strftime("%Y-%m-%d")}))
    os.replace(current, home / "current.json")
    versions = sorted((p for p in home.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime)
    for old in versions[:-KEPT]:
        shutil.rmtree(old)
    print(f"{kind}: {name}", flush=True)


def main() -> None:
    fonts = Path.home() / ".fonts"
    fonts.mkdir(exist_ok=True)
    for font in (DOCS / "presentation/assets").glob("*.ttf"):
        shutil.copy(font, fonts)
    failed = False
    parts = {
        "slides": (lambda: DECK, slides),
        "report": (lambda: REPORT, report),
        "film": (film_source, film),
    }
    for kind, (source, make) in parts.items():
        try:
            publish(kind, source(), make)
        except (OSError, RuntimeError, ValueError, zipfile.BadZipFile) as problem:
            print(f"{kind}: {problem}", file=sys.stderr, flush=True)
            failed = True
    sys.exit(failed)


if __name__ == "__main__":
    main()
