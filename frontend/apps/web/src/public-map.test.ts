import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { destination, verifiedAsset } from "../../../tooling/scripts/public-map";

test("only the approved archive, label glyphs and font license enter the web tree", () => {
  expect(destination("basemap.pmtiles")).toBe("maps/basemap.pmtiles");
  expect(destination("1536-1791.pbf")).toBe("maps/fonts/Noto Sans Regular/1536-1791.pbf");
  expect(destination("OFL.txt")).toBe("NotoSans-OFL.txt");
  for (const path of ["../0-255.pbf", "satellite.png", "index.html"]) expect(() => destination(path)).toThrow();
});

test("the release build refuses a missing or modified map asset", async () => {
  const digest = createHash("sha256").update("tiles").digest("hex");
  await expect(verifiedAsset(new Response("tiles"), digest)).resolves.toEqual(Buffer.from("tiles"));
  await expect(verifiedAsset(new Response("other"), digest)).rejects.toThrow(/checksum/);
  await expect(verifiedAsset(new Response("tiles", { status: 404 }), digest)).rejects.toThrow(/404/);
});
