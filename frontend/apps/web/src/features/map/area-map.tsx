import { useMemo, useState } from "react";
import type { language } from "@rescuevision/i18n";
import Canvas, { webgl } from "./canvas";
import { areaFeatures, type AreaGeometry } from "./features";

export function AreaMap({ locale, rows, selected, select, layer }: {
  locale: ReturnType<typeof language>; rows: { id: string; geom: AreaGeometry }[];
  selected?: string; select: (id: string) => void; layer: "hazards" | "assets" | "cases" | "buildings";
}) {
  const [drawn] = useState(webgl);
  const data = useMemo(() => areaFeatures(rows), [rows]);
  if (!drawn || !data) return <p role="status">{locale.t("mapUnavailable")}</p>;
  return <>
    <p>{locale.t("hazardMapNote")}</p>
    <Canvas data={data} locale={locale} label={locale.t(layer)} selected={selected} select={id => {
      if (!rows.some(row => row.id === id)) return;
      select(id);
      document.getElementById(layer + "-" + id)?.focus();
    }} />
  </>;
}
