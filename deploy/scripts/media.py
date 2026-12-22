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
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

DOCS = Path("/docs")
OUT = Path("/out")
DECK = DOCS / "presentation/RescueVision-Presentation.pptx"
FILM = DOCS / "presentation/RescueVision-Film.mp4"  # optional; without it, the film inside the deck
REPORT = DOCS / "documentation/main/Project 1 Docs.docx"
KEPT = 2  # versions per kind
POSTER = 13  # the second of the film that shows its title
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


def pdf(source: Path, folder: Path, name: str, kind: str) -> Path:
    # Pictures at 200 dots per inch stay sharp on a projector and keep the file small for a phone.
    options = {
        "Quality": {"type": "long", "value": "88"},
        "ReduceImageResolution": {"type": "boolean", "value": "true"},
        "MaxImageResolution": {"type": "long", "value": "200"},
    }
    form = f"pdf:{kind}_pdf_Export:{json.dumps(options)}"
    run("soffice", "--headless", "--norestore", "--convert-to", form, "--outdir", folder, source)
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
        POSTER,
        "-i",
        source,
        "-vf",
        "scale=1280:-2",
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


def still(source: Path) -> Path:
    """The deck without its films: the converter would store them whole inside the PDF."""
    target = Path("/tmp/still.pptx")
    with zipfile.ZipFile(source) as deck, zipfile.ZipFile(target, "w") as out:
        for item in deck.infolist():
            out.writestr(item, b"" if item.filename.endswith(".mp4") else deck.read(item))
    return target


def draw(paper: Path, folder: Path, number: int) -> None:
    page = Path(f"/tmp/slide-{number}")
    size = ("-scale-to-x", "1920", "-scale-to-y", "-1")
    run("pdftoppm", "-png", "-singlefile", "-f", number, "-l", number, *size, paper, page)
    page = page.with_suffix(".png")
    run("cwebp", "-quiet", "-q", "84", page, "-o", folder / f"{number}.webp")
    small = folder / f"{number}-small.webp"
    run("cwebp", "-quiet", "-q", "80", "-resize", "960", "0", page, "-o", small)
    page.unlink()


def slides(source: Path, folder: Path, address: str) -> dict[str, Any]:
    deck = shutil.copy(source, folder / "RescueVision-Presentation.pptx")
    paper = pdf(still(source), folder, "RescueVision-Presentation.pdf", "impress")
    count = int(run("pdfinfo", paper).split("Pages:")[1].split()[0])
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda number: draw(paper, folder, number), range(1, count + 1)))
    return {
        "count": count,
        "base": address,
        "url": f"{address}/{Path(deck).name}",
        "bytes": Path(deck).stat().st_size,
        "pdf": f"{address}/{paper.name}",
        "pdf_bytes": paper.stat().st_size,
    }


def report(source: Path, folder: Path, address: str) -> dict[str, Any]:
    book = shutil.copy(source, folder / "RescueVision-Report.docx")
    paper = pdf(source, folder, "RescueVision-Report.pdf", "writer")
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
        "film": (film_source, film),
        "slides": (lambda: DECK, slides),
        "report": (lambda: REPORT, report),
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
