import { localizedNumber } from "@rescuevision/i18n";
import { ChevronLeft, ChevronRight, MapPinned, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Action, Command, FileField } from "@rescuevision/ui";
import { fill, useCommand, type AdminProps } from "../common";
import Canvas, { webgl } from "../map/canvas";
import type { Collection } from "../map/features";

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(position).min(4).max(10000).refine(points =>
  points[0]?.[0] === points.at(-1)?.[0] && points[0]?.[1] === points.at(-1)?.[1]);
export const jurisdiction = z.strictObject({
  type: z.literal("MultiPolygon"),
  coordinates: z.array(z.array(ring).min(1).max(50)).min(1).max(100),
}).refine(area => area.coordinates.flat().reduce((total, points) => total + points.length, 0) <= 10000);

type Area = z.infer<typeof jurisdiction>;
interface Props extends AdminProps { id: string; current: unknown; editable: boolean }
const accept = ".json,.geojson,application/geo+json";

function Preview({ area, locale }: { area: Area; locale: AdminProps["locale"] }) {
  const { t } = locale;
  const [drawn] = useState(webgl);
  const [offset, move] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const data = useMemo<Collection>(() => ({ type: "FeatureCollection", features: area.coordinates.map((coordinates, index) => ({
    type: "Feature", properties: { id: String(index) }, geometry: { type: "Polygon", coordinates },
  })) }), [area]);
  const points = useMemo(() => area.coordinates.flatMap((polygon, p) => polygon.flatMap((points, r) =>
    points.map(([lon, lat]) => ({ lon, lat, polygon: p + 1, ring: r + 1 })))), [area]);
  return <>
    {drawn ? <Canvas label={t("jurisdictionMap")} locale={locale} data={data} select={id => {
      const start = points.findIndex(point => point.polygon === Number(id) + 1);
      if (start >= 0) { move(Math.floor(start / 25) * 25); list.current?.focus(); }
    }} /> : <p role="status">{t("mapUnavailable")}</p>}
    <h4 className="text-sm">{t("jurisdictionPoints")}</h4>
    <ol tabIndex={-1} ref={list} className="grid max-block-52 gap-x-4 gap-y-1 overflow-y-auto rounded-lg border border-border p-3 text-xs text-fg-muted tabular-nums @xl:grid-cols-2">{points.slice(offset, offset + 25).map((point, index) =>
      <li className="wrap-anywhere" key={offset + index}>{fill(t("jurisdictionVertex"), {
        lon: localizedNumber(locale, point.lon), lat: localizedNumber(locale, point.lat),
        polygon: point.polygon.toLocaleString(locale.locale), ring: point.ring.toLocaleString(locale.locale),
      })}</li>)}</ol>
    {offset > 0 && <Action icon={ChevronLeft} variant="secondary" label={t("previousVertices")} onPress={() => { move(offset - 25); }} />}
    {offset + 25 < points.length && <Action icon={ChevronRight} variant="secondary" label={t("nextVertices")} onPress={() => { move(offset + 25); }} />}
  </>;
}

export function Jurisdiction(props: Props) {
  const { locale, current, id, api, editable } = props;
  const { t } = locale;
  const command = useCommand(props);
  const [draft, save] = useState<Area>();
  const [busy, lock] = useState(false);
  const [invalid, reject] = useState(false);
  const [version, reset] = useState(0);
  const [fileKey, clear] = useState(0);
  const existing = useMemo(() => jurisdiction.safeParse(current), [current]);
  const area = draft ?? existing.data;
  const reader = useRef<FileReader | undefined>(undefined);
  useEffect(() => () => { reader.current?.abort(); }, []);
  function choose(file?: File) {
    reader.current?.abort();
    reset(n => n + 1);
    save(undefined);
    reject(false);
    if (!file) { clear(n => n + 1); return; }
    if (file.size < 1 || file.size > 1024 * 1024) { reject(true); return; }
    const input = new FileReader();
    reader.current = input;
    lock(true);
    input.onload = () => {
      try {
        if (typeof input.result !== "string") { reject(true); return; }
        const parsed = jurisdiction.parse(JSON.parse(input.result));
        save(parsed);
      } catch {
        reject(true);
      }
    };
    input.onerror = () => { reject(true); };
    input.onloadend = () => { lock(false); };
    input.readAsText(file);
  }

  async function update(value: Area | null) {
    lock(true);
    try {
      await api.update(id, { jurisdiction: value });
      return t("done");
    } finally {
      lock(false);
    }
  }
  return <section className="grid min-inline-0 gap-3 border-bs border-be border-border py-4" aria-label={t("jurisdiction")}>
    <h3>{t(draft ? "jurisdictionPreview" : "jurisdiction")}</h3>
    {busy && <p role="status">{t("loading")}</p>}
    {(invalid || (!draft && current !== null && !existing.success)) && <p role="alert">{t("errors.invalid_geometry")}</p>}
    {!area && current === null && !busy && <p>{t("unset")}</p>}
    {area && <Preview key={version} area={area} locale={locale} />}
    {editable && <>
      <FileField key={fileKey} label={t("jurisdictionFile")} accept={accept} disabled={busy} choose={choose} />
      {draft ? <>
        <Command icon={MapPinned} key={version} {...command} label={t("jurisdictionReplace")} run={() => update(draft)} />
        <Action icon={X} variant="secondary" label={t("cancel")} disabled={busy} onPress={() => { choose(); }} />
      </> : current !== null && !invalid &&
        <Command icon={Trash2} destructive {...command} label={t("jurisdictionClear")} run={() => update(null)} />}
    </>}
  </section>;
}
