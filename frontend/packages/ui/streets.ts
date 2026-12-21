import { layers, namedFlavor } from "@protomaps/basemaps";

// The street map's own look comes from the open basemap style, light or dark with the app.
// Its icon sheet is not shipped, so layers made only of icons are left out.
const icons = ["roads_oneway", "roads_shields"];

export function streets(light: boolean, lang: string, face: string[]) {
  return layers("basemap", namedFlavor(light ? "light" : "dark"), { lang })
    .filter(layer => !icons.includes(layer.id))
    .map(layer => {
      // Each map already owns a layer named "background".
      if (layer.type === "background") return { ...layer, id: "street-background" };
      if (layer.type !== "symbol") return layer;
      const layout = { ...layer.layout, "text-font": face };
      delete layout["icon-image"];
      return { ...layer, layout };
    });
}
