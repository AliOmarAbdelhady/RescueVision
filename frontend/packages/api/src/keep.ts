import type { PublicFiles } from "./files";
import { ApiError } from "./problem";

// Saves the film in its best quality, the slides and the page itself on this device, so
// the show plays at once and without any internet. worker.ts serves them.
const STORE = "rv-show";
type Film = NonNullable<PublicFiles["film"]>;
interface Piece { url: string; weight: number; film?: boolean }

const able = () => typeof caches !== "undefined";
const beside = (name: string, playlist: string) => new URL(name, new URL(playlist, window.location.origin)).pathname;

async function add(cache: Cache, url: string, fresh = false) {
  if (!fresh && await cache.match(url)) return;
  const response = await fetch(url, { credentials: "omit", priority: "low", headers: url === "/about" ? { Accept: "text/html" } : {} }).catch(async (cause: unknown) => {
    // Without a connection the saved copy stays the newest one.
    const old = fresh ? await cache.match(url) : undefined;
    if (old) return old;
    throw cause;
  });
  if (response.status !== 200) throw new ApiError(response.status);
  await cache.put(url, response);
}

// The best size in the stream: its playlist, its parts and how many seconds each one lasts.
async function reel(cache: Cache, film: Film) {
  const text = async (url: string) => (await cache.match(url))?.text() ?? "";
  const lines = (await text(film.stream)).split("\n");
  let [name, most] = ["", 0];
  lines.forEach((line, index) => {
    const rate = Number(/^#EXT-X-STREAM-INF:.*?BANDWIDTH=(\d+)/.exec(line)?.[1] ?? 0);
    if (rate > most) [name, most] = [lines[index + 1]?.trim() ?? "", rate];
  });
  if (!name) return undefined;
  const list = beside(name, film.stream);
  return { list, async parts() {
    const body = await text(list);
    const head = /#EXT-X-MAP:URI="([^"]+)"/.exec(body)?.[1];
    const parts = Array.from(body.matchAll(/#EXTINF:([\d.]+)[^\n]*\n([^#\n]+)/g), ([, seconds, part]) => ({ url: beside(part?.trim() ?? "", list), seconds: Number(seconds) }));
    return head && parts.length ? [{ url: beside(head, list), seconds: 0 }, ...parts] : [];
  } };
}

// How many seconds from the start of the film are already on this device.
export async function keptSeconds(film: Film) {
  if (!able()) return 0;
  const cache = await caches.open(STORE);
  let seconds = 0;
  for (const part of await (await reel(cache, film))?.parts() ?? []) {
    if (!await cache.match(part.url)) return seconds;
    seconds += part.seconds;
  }
  return seconds;
}

// `turn` lets the player go first on a slow connection. `page` lists the page's own files.
// `tidy` removes what an older film, deck or release left behind.
export async function keepShow({ film, slides }: PublicFiles, { page, turn, report, live, tidy }: {
  page: () => string[]; turn: () => Promise<void>; report: (share: number) => void; live: () => boolean; tidy: boolean;
}) {
  if (!able() || !film) return;
  const cache = await caches.open(STORE);
  await Promise.all(["/about", "/get/index.json"].map(url => add(cache, url, true)));
  await Promise.all(page().map(url => add(cache, url)));
  await add(cache, film.stream);
  const best = await reel(cache, film);
  if (!best) throw new ApiError(0);
  await add(cache, best.list);
  const parts = await best.parts();
  if (!parts.length) throw new ApiError(0);
  const pictures = [film.poster, film.tiles.url, ...slides ? [
    ...slides.scenes.flatMap((scene, index) => [`${slides.base}/${String(index + 1)}-small.webp`, `${slides.base}/${String(index + 1)}.webp`, ...scene.layers.map(({ src }) => src)]),
  ] : []];
  const reels = parts.map(({ url }) => ({ url, weight: film.best_bytes / parts.length, film: true }));
  // The start of the film, every slide, the rest of the film, then the PowerPoint file.
  const pieces: Piece[] = [
    ...reels.slice(0, 5), ...Array.from(new Set(pictures), url => ({ url, weight: 100_000 })), ...reels.slice(5),
    ...slides ? [{ url: slides.url, weight: slides.bytes }] : [],
  ];
  const total = pieces.reduce((sum, { weight }) => sum + weight, 0);
  let [next, done] = [0, 0];
  async function work() {
    for (let piece = pieces[next++]; piece && live(); piece = pieces[next++]) {
      if (piece.film && !await cache.match(piece.url)) await turn();
      if (!live()) return;
      // One lost piece on a weak connection is asked for again before giving up.
      const { url } = piece;
      await add(cache, url).catch(() => add(cache, url));
      done += piece.weight;
      report(done / total);
    }
  }
  await Promise.all([work(), work(), work()]);
  if (!live()) return;
  const own = page();
  await Promise.all(own.map(url => add(cache, url)));
  if (!tidy) return;
  const wanted = new Set(["/about", "/get/index.json", film.stream, best.list, ...own, ...pieces.map(({ url }) => url)]);
  await Promise.all((await cache.keys()).filter(({ url }) => !wanted.has(new URL(url).pathname)).map(request => cache.delete(request)));
}
