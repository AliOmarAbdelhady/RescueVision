import { AdminRecord } from "./record";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { hazardRules, hazardsForRules, matchesOperand, operands, type Gateway, type Rule } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, Results, text, useCommand, value, type AdminProps } from "../common";
import { pick, severity } from "../incidents/manage";

type Props = Omit<AdminProps, "api"> & { client: Gateway };
const kinds = ["HAZARD", "ASSET", "ROAD"] as const;
const distance = z.string().trim().transform(v => ascii(v).replace("٫", "."))
  .pipe(z.string().regex(/^\d+(?:\.\d+)?$/)).transform(Number).pipe(z.number().min(0).max(5000));
const warning = z.string().trim().min(1).max(500).refine(v => !/[{}]/.test(v.replaceAll("{street}", "")));
const flag = (v: boolean | undefined) => v === undefined ? "" : v ? "yes" : "no";
const choice = ["yes", "no"] as const;

function Editor({ locale, api, row }: Pick<Props, "locale"> & { api: ReturnType<typeof hazardRules>; row?: Rule }) {
  const { t } = locale;
  const command = useCommand({ locale, api });
  const inputs: Input[] = [];
  if (!row) inputs.push({ ...text("code", t("ruleCode"), "", 64), schema: z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/) },
    pick(t, "primary_hazard_type", t("hazardKind"), hazardsForRules), pick(t, "secondary_kind", t("ruleSecond"), kinds));
  inputs.push(text("name", t("name"), row?.name), text("description", t("ruleDescription"), row?.description, 500),
    text("secondary_types", t("ruleTypes"), row?.secondary_types.join(", "), 410),
    { key: "max_distance_m", label: t("ruleDistance"), schema: distance, initial: String(row?.max_distance_m ?? ""), limit: 20 },
    { key: "danger_buffer_m", label: t("ruleBuffer"), schema: distance, initial: String(row?.danger_buffer_m ?? ""), limit: 20 },
    { ...severity(locale, String(row?.resulting_severity ?? "")), key: "resulting_severity" },
    pick(t, "closes_roads", t("ruleCloses"), choice, flag(row?.closes_roads)),
    { ...text("warning_template", t("ruleWarning"), row?.warning_template, 500), schema: warning });
  if (row) inputs.push(pick(t, "is_active", t("ruleEnabled"), choice, flag(row.is_active)));
  return <Command {...command} label={t(row ? "ruleEdit" : "ruleAdd")} inputs={inputs} run={async values => {
    const secondary_kind = row?.secondary_kind ?? z.enum(kinds).parse(values.secondary_kind);
    const secondary_types = value(values, "secondary_types").split(/[,،]/).map(v => v.trim());
    if (!matchesOperand(secondary_kind, secondary_types)) throw new Invalid({ secondary_types: t("ruleMismatch") });
    const fields = { name: value(values, "name"), description: value(values, "description"), secondary_types,
      warning_template: warning.parse(values.warning_template), resulting_severity: Number(values.resulting_severity),
      max_distance_m: distance.parse(values.max_distance_m), danger_buffer_m: distance.parse(values.danger_buffer_m),
      closes_roads: values.closes_roads === "yes" };
    if (row) {
      const next = { ...fields, is_active: values.is_active === "yes" };
      const patch = Object.fromEntries(Object.entries(next).filter(([key, v]) => JSON.stringify(row[key as keyof typeof next]) !== JSON.stringify(v)));
      if (!Object.keys(patch).length) throw new Invalid({ name: t("unchangedAdmin") });
      await api.edit(row.id, patch);
    } else await api.create({ ...fields, code: value(values, "code"), secondary_kind,
      primary_hazard_type: z.enum(hazardsForRules).parse(values.primary_hazard_type) });
    return t("done");
  }} />;
}

export default function Rules({ client, user, locale }: Props) {
  const { t } = locale;
  const api = hazardRules(client, { actor: user.id, agency: user.agency?.id, channel: "web" });
  const query = api.useList();
  const rows = query.data?.pages.flatMap(page => page.items);
  const fresh = query.isFetchedAfterMount && query.isSuccess && !query.isFetching;
  const [selected, select] = useState<string>();
  return <>
    {fresh && <>
      <dl className="grid gap-3 rounded-lg bg-field p-4 text-sm">
        {kinds.map(kind => <div className="grid gap-2" key={kind}>
          <dt className="font-semibold">{t(kind)}</dt>
          <dd className="flex flex-wrap gap-2">{operands[kind].map(code =>
            <span className="wrap-anywhere" key={code}>{t(code)} <code className="text-xs text-accent">{code}</code></span>)}</dd>
        </div>)}
      </dl>
      <Editor api={api} locale={locale} />
    </>}
    <Results query={query} locale={locale} empty={!rows?.length}>
      {query.isFetchedAfterMount && rows?.map(row => <AdminRecord key={row.id} icon={ShieldAlert} label={row.name}
        summary={<><bdi>{row.code}</bdi> · {t(row.is_active ? "ACTIVE" : "inactive")}</>}
        expanded={selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}>
        {row.id === selected && <>
          <bdi>{row.description}</bdi>
          <p>{t(row.primary_hazard_type)} · {t(row.secondary_kind)} · <bdi>{row.secondary_types.join(", ")}</bdi></p>
          <p>{t("ruleDistance")} · {row.max_distance_m}</p>
          <p>{t("ruleBuffer")} · {row.danger_buffer_m}</p>
          <p>{t("severity")} · {row.resulting_severity} · {t("ruleCloses")} · {t(flag(row.closes_roads) || "no")}</p>
          <bdi className="rounded-lg bg-field p-3 text-sm">{row.warning_template}</bdi>
          {fresh && <Editor api={api} locale={locale} row={row} />}
        </>}
      </AdminRecord>)}
    </Results>
  </>;
}
