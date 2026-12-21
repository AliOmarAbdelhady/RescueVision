import { Box, Layers2 } from "lucide-react";
import { Action } from "@rescuevision/ui";
import { useMemo, useState } from "react";
import type { language } from "@rescuevision/i18n";
import Canvas, { webgl } from "./canvas";
import { areaFeatures, type AreaGeometry } from "./features";

export function AreaMap({ locale, rows, selected, select, layer }: {
  locale: ReturnType<typeof language>; rows: { id: string; geom: AreaGeometry; height?: number | null }[];
  selected?: string; select: (id: string) => void; layer: "hazards" | "assets" | "cases" | "buildings";
}) {
  const [raised, raise] = useState(false);
  const [drawn] = useState(webgl);
  const data = useMemo(() => areaFeatures(rows), [rows]);
  if (!drawn || !data) return <p role="status">{locale.t("mapUnavailable")}</p>;
  const available = layer === "buildings" && data.features.some(feature => feature.properties.height !== undefined);
  return <>
    <p>{locale.t("hazardMapNote")}</p>
    {layer === "buildings" && <HeightControl locale={locale} available={available} raised={raised} raise={raise} />}
    <Canvas raised={available && raised} data={data} locale={locale} label={locale.t(layer)} selected={selected} select={id => {
      if (!rows.some(row => row.id === id)) return;
      select(id);
      document.getElementById(layer + "-" + id)?.focus();
    }} />
  </>;
}

export function HeightControl({ locale, available, raised, raise }: {
  locale: ReturnType<typeof language>; available: boolean; raised: boolean; raise: (next: boolean) => void;
}) {
  if (!available) return <p>{locale.t("buildingHeightsMissing")}</p>;
  return <>
    <Action icon={raised ? Layers2 : Box} variant="secondary" label={locale.t(raised ? "buildings2D" : "buildings3D")} onPress={() => { raise(!raised); }} />
    {raised && <p>{locale.t("buildingHeightsNote")}</p>}
  </>;
}
