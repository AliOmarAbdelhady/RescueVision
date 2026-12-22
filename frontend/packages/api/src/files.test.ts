import { expect, test } from "vitest";
import { publicFiles } from "./files";

const film = { stream: "/get/film/a1/film.m3u8", url: "/get/film/a1/RescueVision-Film.mp4", poster: "/get/film/a1/poster.webp", tiles: { url: "/get/film/a1/tiles.webp", every: 2, columns: 10, count: 66 },
  best: "/get/film/a1/RescueVision-Film-2K.mp4", best_bytes: 40, bytes: 10, seconds: 132, updated: "2026-12-22" };
const answer = (body: unknown, status = 200) => () => Promise.resolve(Response.json(body, { status }));

test("a part that is not published yet is simply absent", async () => {
  expect(await publicFiles(undefined, answer({ film, commit: "abc" }))).toEqual({ film });
});

test("a missing index and a broken one are errors", async () => {
  await expect(publicFiles(undefined, answer({}, 404))).rejects.toMatchObject({ status: 404 });
  await expect(publicFiles(undefined, () => Promise.resolve(new Response("<html>")))).rejects.toThrow();
});

test("the slides need one scene each", async () => {
  const slides = { count: 2, base: "/get/slides/b", url: "/get/slides/b/a.pptx", bytes: 1, pdf: "/get/slides/b/a.pdf", pdf_bytes: 1, updated: film.updated };
  const scene = { ms: 1200, layers: [{ id: "!!iris", src: "/get/slides/b/layer-1.webp", x: 0.5, y: 0.2, w: 0.3, h: 0.5 }] };
  expect((await publicFiles(undefined, answer({ slides: { ...slides, scenes: [scene, scene] } }))).slides?.scenes).toHaveLength(2);
  expect((await publicFiles(undefined, answer({ slides: { ...slides, scenes: [scene] } }))).slides).toBeUndefined();
});

test("a foreign address or an old entry hides only its own part", async () => {
  const android = { url: "/get/android/a/RescueVision.apk", bytes: 5, version: "0.1.0.1", updated: film.updated };
  for (const broken of [{ ...film, url: "https://elsewhere.example/a.mp4" }, { ...film, tiles: undefined }]) {
    expect(await publicFiles(undefined, answer({ film: broken, android }))).toEqual({ android });
  }
});
