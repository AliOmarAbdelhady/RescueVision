import { useMemo, useRef, useState } from "react";
import type { Alerts } from "@rescuevision/api";
import Canvas, { bounds, webgl } from "../map/canvas";
import { areaFeatures } from "../map/features";
import type { Locale } from "./manage";

const directions = ["west", "south", "east", "north"] as const;

export default function DangerZone({ row, locale }: { row: NonNullable<ReturnType<Alerts["useDetail"]>["data"]>; locale: Locale }) {
  const [drawn] = useState(webgl);
  const description = useRef<HTMLParagraphElement>(null);
  const data = useMemo(() => areaFeatures([{ id: row.id, geom: row.danger_zone }]), [row]);
  const edges = data && bounds(data);
  const { t } = locale;
  if (!data || !edges) return <p role="status">{t("mapUnavailable")}</p>;
  return <>
    <p ref={description} tabIndex={-1}>{t("alertZoneBounds")}</p>
    <dl>{directions.map((edge, index) => <div key={edge}>
      <dt>{t(edge)}</dt>
      <dd>{edges[index]?.toLocaleString(locale.locale, { maximumFractionDigits: 7 })}</dd>
    </div>)}</dl>
    {drawn ? <Canvas label={t("alertZone")} data={data} locale={locale} selected={row.id}
      select={() => { description.current?.focus(); }} /> : <p role="status">{t("mapUnavailable")}</p>}
  </>;
}
