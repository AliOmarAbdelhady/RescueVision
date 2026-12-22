import { expect, test } from "vitest";
import { publicFiles } from "./files";

const film = { stream: "/get/film/a1/film.m3u8", url: "/get/film/a1/RescueVision-Film.mp4", poster: "/get/film/a1/poster.webp",
  bytes: 10, seconds: 132, updated: "2026-12-22" };
const answer = (body: unknown, status = 200) => () => Promise.resolve(Response.json(body, { status }));

test("a part that is not published yet is simply absent", async () => {
  expect(await publicFiles(undefined, answer({ film, commit: "abc" }))).toEqual({ film });
});

test("a missing index, a foreign address and a broken one are errors", async () => {
  await expect(publicFiles(undefined, answer({}, 404))).rejects.toMatchObject({ status: 404 });
  await expect(publicFiles(undefined, answer({ film: { ...film, url: "https://elsewhere.example/a.mp4" } }))).rejects.toThrow();
  await expect(publicFiles(undefined, () => Promise.resolve(new Response("<html>")))).rejects.toThrow();
});
