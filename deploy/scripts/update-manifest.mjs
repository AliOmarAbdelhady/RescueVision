// Turn one `expo export` into static files that expo-updates can read (protocol v1).
//   node update-manifest.mjs <export> <public config> <out> <public url> <runtime> <platform>
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const [source, config, out, address, runtimeVersion, platform] = process.argv.slice(2);
const types = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", ttf: "font/ttf", json: "application/json" };
const { bundle, assets } = JSON.parse(readFileSync(join(source, "metadata.json"), "utf8")).fileMetadata[platform];
mkdirSync(join(out, "assets"), { recursive: true });

function publish(path, extension) {
  const bytes = readFileSync(join(source, path));
  const hash = createHash("sha256").update(bytes).digest("base64url");
  const name = hash + "." + extension;
  if (!existsSync(join(out, "assets", name))) copyFileSync(join(source, path), join(out, "assets", name));
  return {
    hash, key: createHash("md5").update(bytes).digest("hex"), url: `${address}/assets/${name}`,
    contentType: types[extension] ?? (extension === "js" ? "application/javascript" : "application/octet-stream"),
  };
}

const manifest = {
  id: randomUUID(), createdAt: new Date().toISOString(), runtimeVersion, metadata: {},
  launchAsset: publish(bundle, "js"),
  assets: assets.map(({ path, ext }) => ({ ...publish(path, ext), fileExtension: "." + ext })),
  extra: { expoClient: JSON.parse(readFileSync(config, "utf8")) },
};
const folder = join(out, platform, runtimeVersion);
mkdirSync(folder, { recursive: true });
// Assets first, then the manifest in one step: a phone never sees half an update.
writeFileSync(join(folder, "manifest.new"), JSON.stringify(manifest));
renameSync(join(folder, "manifest.new"), join(folder, "manifest.json"));
console.log(`update ${manifest.id} for ${platform} ${runtimeVersion}`);
