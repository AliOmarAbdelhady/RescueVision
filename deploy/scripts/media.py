"""Turn the film, the slides and the report in docs/ into files a phone can open.

Runs in the image from deploy/Media.Dockerfile, without a network. Each result goes to
/out/<kind>/<hash of its source>/ and /out/<kind>/current.json names the newest one, so
a page that is open keeps working while a new version is made.
"""

import hashlib
import html
import inspect
import json
import math
import os
import posixpath
import re
import shutil
import subprocess
import sys
import time
import zipfile
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

DOCS = Path("/docs")
OUT = Path("/out")
DECK = DOCS / "presentation/RescueVision-Presentation.pptx"
FILM = Path("/film.mp4")  # publish.sh downloads the file that docs/presentation/film.json names
REPORT = DOCS / "documentation/main/Project 1 Docs.docx"
Make = Callable[[Path, Path, str], dict[str, Any]]
KEPT = 2  # versions per kind
POSTER = 13  # the second of the film that shows its title
# The film itself is the largest size, untouched. These are for slower connections:
# name, height, quality, highest video rate, sound rate and frames a second.
SIZES = [
    ("1080", 1080, 19, "9000k", "192k", 60),
    ("720", 720, 21, "4500k", "160k", 60),
    ("480", 480, 23, "1400k", "96k", 30),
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


def film(source: Path, folder: Path, address: str) -> dict[str, Any]:
    """The original and three smaller sizes in short pieces: the player picks what fits."""
    split = f"[0:v]split={len(SIZES)}" + "".join(f"[s{i}]" for i in range(len(SIZES)))
    scale = [
        f"[s{i}]scale=-2:{size[1]}:flags=lanczos,fps={size[5]},format=yuv420p[v{i}]"
        for i, size in enumerate(SIZES)
    ]
    graph = ";".join([split, *scale])
    command: list[object] = ["ffmpeg", "-nostdin", "-y", "-i", source, "-filter_complex", graph]
    command += ["-map", "0:v:0", "-map", "0:a:0", "-c:v:0", "copy", "-c:a:0", "copy"]
    for i, (_, _, quality, rate, sound, _) in enumerate(SIZES, 1):
        command += ["-map", f"[v{i - 1}]", "-map", "0:a:0", f"-c:v:{i}", "libx264"]
        command += [f"-crf:v:{i}", quality, f"-maxrate:v:{i}", rate]
        command += [f"-bufsize:v:{i}", f"{int(rate[:-1]) * 2}k", f"-preset:v:{i}", "medium"]
        # Cut every size where the original can be cut, so a change of size is not visible.
        command += [f"-profile:v:{i}", "high", f"-force_key_frames:v:{i}", "source"]
        command += [f"-c:a:{i}", "aac", f"-ac:a:{i}", "2", f"-b:a:{i}", sound]
    command += ["-f", "hls", "-hls_time", "4", "-hls_playlist_type", "vod"]
    command += ["-hls_segment_type", "fmp4", "-hls_flags", "independent_segments"]
    names = ["1440", *(size[0] for size in SIZES)]
    streams = " ".join(f"v:{i},a:{i},name:{name}" for i, name in enumerate(names))
    command += ["-master_pl_name", "film.m3u8", "-var_stream_map", streams]
    command += ["-hls_segment_filename", folder / "%v/%03d.m4s", folder / "%v/index.m3u8"]
    run(*command)
    fast = ("-c", "copy", "-movflags", "+faststart")
    best = folder / "RescueVision-Film-2K.mp4"
    run("ffmpeg", "-nostdin", "-y", "-i", source, "-map", "0:v:0", "-map", "0:a:0", *fast, best)
    whole = folder / "RescueVision-Film.mp4"
    run("ffmpeg", "-nostdin", "-y", "-i", folder / "1080/index.m3u8", *fast, whole)
    picture = ("-frames:v", "1", "-c:v", "libwebp", "-quality", "86", folder / "poster.webp")
    run("ffmpeg", "-nostdin", "-y", "-ss", POSTER, "-i", source, "-vf", "scale=1920:-2", *picture)
    seconds = float(
        run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source)
    )
    # One small picture for every two seconds, all in one file, for the preview on the time bar.
    count = math.ceil(seconds / 2)
    sheet = f"fps=1/2:start_time=0,scale=240:135,tile=10x{math.ceil(count / 10)}"
    tiles = ("-frames:v", "1", "-c:v", "libwebp", "-quality", "70", folder / "tiles.webp")
    run("ffmpeg", "-nostdin", "-y", "-i", folder / "480/index.m3u8", "-vf", sheet, *tiles)
    return {
        "tiles": {"url": f"{address}/tiles.webp", "every": 2, "columns": 10, "count": count},
        "stream": f"{address}/film.m3u8",
        "url": f"{address}/{whole.name}",
        "bytes": whole.stat().st_size,
        "best": f"{address}/{best.name}",
        "best_bytes": best.stat().st_size,
        "poster": f"{address}/poster.webp",
        "seconds": round(seconds),
    }


P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
DUR = "{http://schemas.microsoft.com/office/powerpoint/2010/main}dur"


def related(deck: zipfile.ZipFile, part: str) -> dict[str, str]:
    folder, name = part.rsplit("/", 1)
    links = ElementTree.fromstring(deck.read(f"{folder}/_rels/{name}.rels"))
    return {
        link.attrib["Id"]: posixpath.normpath(posixpath.join(folder, link.attrib["Target"]))
        for link in links
        if link.get("TargetMode") != "External"
    }


def scenes(source: Path, folder: Path, address: str) -> tuple[list[dict[str, Any]], Path]:
    """What moves between slides, and a copy of the deck without it.

    PowerPoint's Morph moves an object to its place on the next slide when both have the
    same name starting with "!!". The browser does the same with these pictures, and fades
    the rest of the slide.
    """
    found: list[dict[str, Any]] = []
    pictures: dict[str, str] = {}
    bare = Path("/tmp/bare.pptx")
    with zipfile.ZipFile(source) as deck:
        show = ElementTree.fromstring(deck.read("ppt/presentation.xml"))
        size = show.find(f"{P}sldSz")
        if size is None:
            raise RuntimeError("the deck has no slide size")
        wide, high = int(size.attrib["cx"]), int(size.attrib["cy"])
        parts = related(deck, "ppt/presentation.xml")
        slides = [parts[item.attrib[f"{R}id"]] for item in show.iter(f"{P}sldId")]
        changed: dict[str, bytes] = {}
        for part in slides:
            text = deck.read(part).decode()
            links = related(deck, part)
            root = ElementTree.fromstring(text)
            layers = []
            for shape in root.iterfind(f"{P}cSld/{P}spTree/{P}pic"):
                facts = shape.find(f"{P}nvPicPr/{P}cNvPr")
                image = shape.find(f"{P}blipFill/{A}blip")
                place = shape.find(f"{P}spPr/{A}xfrm")
                if facts is None or image is None or place is None or place.get("rot"):
                    continue
                start, extent = place.find(f"{A}off"), place.find(f"{A}ext")
                name = facts.get("name", "")
                if not name.startswith("!!") or start is None or extent is None:
                    continue
                layers.append(
                    {
                        "id": name,
                        "src": links[image.attrib[f"{R}embed"]],
                        "x": round(int(start.attrib["x"]) / wide, 5),
                        "y": round(int(start.attrib["y"]) / high, 5),
                        "w": round(int(extent.attrib["cx"]) / wide, 5),
                        "h": round(int(extent.attrib["cy"]) / high, 5),
                    }
                )
            time_set = [item.get(DUR) for item in root.iter(f"{P}transition")]
            found.append({"ms": int(next((t for t in time_set if t), "1200")), "layers": layers})
        for index, scene in enumerate(found):
            beside = found[max(0, index - 1) : index] + found[index + 1 : index + 2]
            near = {layer["id"] for other in beside for layer in other["layers"]}
            scene["keep"] = [layer for layer in scene["layers"] if layer["id"] in near]
        for part, scene in zip(slides, found, strict=True):
            text = deck.read(part).decode()
            for layer in scene["keep"]:
                named = re.escape(html.escape(layer["id"]))
                inner = "(?:(?!</p:pic>).)*?"
                text, cut = re.subn(
                    rf'<p:pic>{inner}<p:cNvPr [^>]*name="{named}".*?</p:pic>', "", text, flags=re.S
                )
                if cut != 1:
                    raise RuntimeError(f"{part}: {layer['id']} was not found once")
                file = layer["src"]
                if file not in pictures:
                    pictures[file] = f"layer-{len(pictures) + 1}.webp"
                    raw = Path("/tmp/layer") / Path(file).name
                    raw.parent.mkdir(exist_ok=True)
                    raw.write_bytes(deck.read(file))
                    run("cwebp", "-quiet", "-q", "90", raw, "-o", folder / pictures[file])
                layer["src"] = f"{address}/{pictures[file]}"
            changed[part] = text.encode()
        with zipfile.ZipFile(bare, "w") as out:
            for item in deck.infolist():
                out.writestr(item, changed.get(item.filename) or deck.read(item))
    return [{"ms": scene["ms"], "layers": scene["keep"]} for scene in found], bare


def draw(paper: Path, folder: Path, number: int) -> None:
    page = Path(f"/tmp/slide-{number}")
    size = ("-scale-to-x", "2560", "-scale-to-y", "-1")
    run("pdftoppm", "-png", "-singlefile", "-f", number, "-l", number, *size, paper, page)
    page = page.with_suffix(".png")
    run("cwebp", "-quiet", "-q", "84", page, "-o", folder / f"{number}.webp")
    small = folder / f"{number}-small.webp"
    run("cwebp", "-quiet", "-q", "80", "-resize", "1280", "0", page, "-o", small)
    page.unlink()


def slides(source: Path, folder: Path, address: str) -> dict[str, Any]:
    deck = shutil.copy(source, folder / "RescueVision-Presentation.pptx")
    paper = pdf(source, folder, "RescueVision-Presentation.pdf", "impress")
    moving, bare = scenes(source, folder, address)
    drawn = pdf(bare, Path("/tmp"), "drawn.pdf", "impress")
    count = int(run("pdfinfo", drawn).split("Pages:")[1].split()[0])
    if count != len(moving):
        raise RuntimeError(f"{len(moving)} slides, but {count} were drawn")
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda number: draw(drawn, folder, number), range(1, count + 1)))
    return {
        "count": count,
        "base": address,
        "scenes": moving,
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


def publish(kind: str, source: Path, make: Make, *steps: Callable[..., Any]) -> None:
    # A new version when the source or the code that turns it into this kind has changed.
    code = [inspect.getsource(step) for step in (make, run, *steps)]
    digest = hashlib.sha256("".join([*code, repr(SIZES), str(POSTER)]).encode())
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
    parts: list[tuple[str, Path, Make, tuple[Callable[..., Any], ...]]] = [
        ("slides", DECK, slides, (pdf, scenes, draw)),
        ("report", REPORT, report, (pdf,)),
        ("film", FILM, film, ()),
    ]
    for kind, source, make, steps in parts:
        try:
            publish(kind, source, make, *steps)
        except (OSError, RuntimeError, ValueError, zipfile.BadZipFile) as problem:
            print(f"{kind}: {problem}", file=sys.stderr, flush=True)
            failed = True
    sys.exit(failed)


if __name__ == "__main__":
    main()
