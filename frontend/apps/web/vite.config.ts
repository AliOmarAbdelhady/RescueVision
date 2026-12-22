import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// MapLibre consumes concrete paint values. Resolve only the semantic tokens
// used for zone rendering at build time and fail the build on missing values.
const theme = readFileSync(new URL("../../packages/config/tailwind/theme.css", import.meta.url), "utf8");
function declarations(source: string) {
  return new Map(Array.from(source.matchAll(/(--[\w-]+):\s*([^;]+);/g), match => [match[1], match[2]?.trim()]));
}
const base = declarations(theme.split("@theme inline")[0] ?? "");
function mapPalette(mode: "dark" | "light") {
  const block = theme.split('[data-theme="' + mode + '"]')[1]?.split("}")[0];
  if (!block) throw new Error("Missing theme " + mode);
  const tokens = declarations(block);
  function resolve(name: string) {
    const raw = tokens.get(name);
    const alias = raw?.match(/^var\((--[\w-]+)\)$/)?.[1];
    const value = alias ? base.get(alias) : raw;
    if (!value || value.includes("var(")) throw new Error("Unresolved map token " + name);
    return value;
  }
  return { surface: resolve("--rs-surface"), ink: resolve("--rs-fg"), accent: resolve("--rs-accent") };
}

export default defineConfig({
  // The service worker (packages/api/src/worker.ts) needs a fixed address at the root of the site.
  build: { rollupOptions: {
    input: { index: "index.html", sw: "../../packages/api/src/worker.ts" },
    output: { entryFileNames: ({ name }) => name === "sw" ? "sw.js" : "assets/[name]-[hash].js" },
  } },
  plugins: [tailwindcss(), {
    name: "require-storage-origin",
    apply: "build",
    configResolved(config) {
      if (config.mode !== "production") return;
      // Match the upload client's canonical origin before Vite emits any assets.
      const value: unknown = config.env.VITE_STORAGE_ORIGIN;
      const url = typeof value === "string" && URL.canParse(value) ? new URL(value) : undefined;
      if (url?.protocol !== "https:" || url.origin !== value) {
        throw new Error("Set VITE_STORAGE_ORIGIN to the public HTTPS console origin without a trailing slash, for example https://console.example.org");
      }
    },
  }],
  define: { __MAP_PALETTES__: JSON.stringify({ dark: mapPalette("dark"), light: mapPalette("light") }) },
});
