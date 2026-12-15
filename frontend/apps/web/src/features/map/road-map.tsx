import { fill } from "../common";
import { useMemo, useState } from "react";
import type { Segment } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import Canvas, { webgl } from "./canvas";
import { roadLines } from "./features";

interface Props {
  rows: Segment[]; locale: ReturnType<typeof language>; selected?: number;
  select: (id: number) => void; updated: number;
}

export function RoadMap({ rows, locale, selected, select, updated }: Props) {
  const [drawn] = useState(webgl);
  const data = useMemo(() => roadLines(rows), [rows]);
  if (!drawn || !data) return <p role="status">{locale.t("mapUnavailable")}</p>;
  return <>
    <p>{fill(locale.t("updated"), { time: new Date(updated).toLocaleString(locale.locale) })}</p>
    <p>{locale.t("roadLegend")}</p>
    <Canvas data={data} locale={locale} label={locale.t("roads")} selected={selected?.toString()} select={id => {
      const match = rows.find(row => String(row.id) === id);
      if (match) select(match.id);
    }} />
  </>;
}
