import type { LayerSpecification, RasterSourceSpecification, VectorSourceSpecification } from "maplibre-gl";

export async function baseLayers(source: RasterSourceSpecification | VectorSourceSpecification, theme: string | undefined, lang: string): Promise<LayerSpecification[]> {
  if (source.type === "raster") return [{ id: "basemap", source: "basemap", type: "raster" }];
  const { streets } = await import("@rescuevision/ui/streets");
  return streets(theme === "light", lang, ["Inter Variable", "IBM Plex Sans Arabic"]);
}
