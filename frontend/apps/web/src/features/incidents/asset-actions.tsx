import { MapPin, Pencil, Spline, VectorSquare, Zap } from "lucide-react";
import { assetsForRules as kinds } from "@rescuevision/api";
import { z } from "zod";
import type { Hazards, components } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, useCommand } from "../common";
import { degrees, edges, pick, point, pointFields, ring, type Locale } from "./manage";

type Model = components["schemas"];
type Shape = Model["AssetCreate"]["geom"];
type Values = Record<string, string>;
interface Props { api: Hazards; locale: Locale }
type Row = Pick<Model["Asset"], "id" | "operator" | "voltage_kv">;
const power = ["UNKNOWN", "ENERGIZED", "DE_ENERGIZED"] as const;
const voltage = z.preprocess(ascii, z.string().regex(/^(?:\d{1,4}(?:\.\d{1,5})?)?$/).refine(value => Number(value) <= 1500));

function details(t: Locale["t"], row?: Row): Input[] {
  return [
    { key: "operator", label: t("assetOperator"), initial: row?.operator ?? "", limit: 120, schema: z.string().trim().max(120) },
    { key: "voltage_kv", label: t("assetKv"), initial: row?.voltage_kv?.toString() ?? "", limit: 10, schema: voltage },
  ];
}

function attributes(values: Values) {
  const operator = (values.operator ?? "").trim();
  const kv = voltage.parse(values.voltage_kv);
  return { operator: operator || null, voltage_kv: kv ? Number(kv) : null };
}

function line(t: Locale["t"], values: Values): Shape {
  const start = point(t, values);
  const end: [number, number] = [Number(ascii(values.endLon)), Number(ascii(values.endLat))];
  if (Math.abs(end[0]) > 180 || Math.abs(end[1]) > 90 || (start[0] === end[0] && start[1] === end[1])) {
    throw new Invalid({ endLon: t("errors.invalid_geometry") });
  }
  return { type: "LineString", coordinates: [start, end] };
}

export function AssetShape({ api, locale, id }: Props & { id?: string }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const fields = id ? [] : [pick(t, "asset_type", t("assetKind"), kinds), ...details(t)];
  async function submit(values: Values, geom: Shape) {
    if (id) await api.edit(id, { geom });
    else await api.create({ ...attributes(values), asset_type: z.enum(kinds).parse(values.asset_type), geom, power_state: "UNKNOWN" });
    return t("done");
  }
  return <>
    <Command icon={MapPin} {...command} label={t(id ? "assetMovePoint" : "assetPoint")} inputs={[...fields, ...pointFields(t)]}
      run={values => submit(values, { type: "Point", coordinates: point(t, values) })} />
    <Command icon={Spline} {...command} label={t(id ? "assetMoveLine" : "assetLine")} inputs={[...fields, ...pointFields(t),
      { key: "endLat", label: t("endLatitude"), limit: 12, schema: degrees },
      { key: "endLon", label: t("endLongitude"), limit: 12, schema: degrees },
    ]} run={values => submit(values, line(t, values))} />
    <Command icon={VectorSquare} {...command} label={t(id ? "assetMoveArea" : "assetArea")} inputs={[...fields, ...edges(t)]}
      run={values => submit(values, { type: "Polygon", coordinates: [ring(t, values)] })} />
  </>;
}

export function AssetActions({ api, locale, row }: Props & { row: Row }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <>
    <Command icon={Pencil} {...command} label={t("assetEdit")} inputs={details(t, row)} run={async values => {
      const data = attributes(values);
      const changed = { ...(data.operator !== row.operator ? { operator: data.operator } : {}),
        ...(data.voltage_kv !== row.voltage_kv ? { voltage_kv: data.voltage_kv } : {}) };
      if (!Object.keys(changed).length) throw new Invalid({ operator: t("invalidField") });
      await api.edit(row.id, changed);
      return t("done");
    }} />
    <AssetShape api={api} locale={locale} id={row.id} />
    <Command icon={Zap} {...command} label={t("assetSetPower")} inputs={[
      pick(t, "power_state", t("assetPower"), power),
      { key: "note", label: t("assetNote"), limit: 300, schema: z.string().trim().max(300) },
    ]} run={async values => {
      const note = (values.note ?? "").trim();
      await api.power(row.id, { power_state: z.enum(power).parse(values.power_state), note: note || null });
      return t("done");
    }} />
  </>;
}
