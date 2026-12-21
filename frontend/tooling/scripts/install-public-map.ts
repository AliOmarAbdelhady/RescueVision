import { resolve } from "node:path";
import { installMap } from "./public-map";

if (process.env.VITE_STORAGE_ORIGIN === "https://rescuevision.app") {
  await installMap(resolve(import.meta.dirname, "../../apps/web/dist"));
}
