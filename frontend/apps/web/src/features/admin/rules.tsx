import { RecordRow } from "../record";
import { Pencil, Plus, ChevronDown, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { hazardRules, hazardsForRules, matchesOperand, operands, type Gateway, type Rule } from "@rescuevision/api";
import { Command, Invalid, type Input } from "@rescuevision/ui";
import { ascii, Results, text, useCommand, value, type AdminProps } from "../common";
import { pick, severity } from "../incidents/manage";
import { Resting, RulesWait } from "./ghosts";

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
  return <Command icon={row ? Pencil : Plus} {...command} label={t(row ? "ruleEdit" : "ruleAdd")} inputs={inputs} run={async values => {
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

function Facts({ row, locale }: Pick<Props, "locale"> & { row: Rule }) {
  const { t } = locale;
  const metres = (n: number) => t("mapMetres").replace("{n}", n.toLocaleString(locale.locale));
  const paired = operands[row.secondary_kind].filter(code => row.secondary_types.includes(code)).map(code => t(code));
  const facts = [
    { key: "hazardKind", fact: t(row.primary_hazard_type) },
    { key: "ruleSecond", fact: new Intl.ListFormat(locale.locale, { type: "disjunction" }).format(paired) },
    { key: "ruleWithin", fact: metres(row.max_distance_m) },
    { key: "ruleClears", fact: metres(row.danger_buffer_m) },
    { key: "ruleCloses", fact: t(row.closes_roads ? "yes" : "no") },
  ] as const;
  return <dl className="grid gap-3 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
    {facts.map(({ key, fact }) => <div key={key} className="grid content-start gap-0.5">
      <dt className="text-fg-muted">{t(key)}</dt><dd className="font-medium">{fact}</dd>
    </div>)}
    <div className="grid content-start gap-0.5"><dt className="text-fg-muted">{t("auditRecord")}</dt>
      <dd><code className="text-xs wrap-anywhere">{row.code}</code></dd></div>
  </dl>;
}

export default function Rules({ client, user, locale }: Props) {
  const { t } = locale;
  const api = hazardRules(client, { actor: user.id, agency: user.agency?.id, channel: "web" });
  const query = api.useList();
  const rows = query.data?.pages.flatMap(page => page.items);
  const fresh = query.isFetchedAfterMount && query.isSuccess && !query.isFetching;
  const [selected, select] = useState<string>();
  return <>
    {fresh ? <Editor api={api} locale={locale} /> : query.isFetchedAfterMount && query.isSuccess && <Resting label={t("ruleAdd")} />}
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={!rows?.length} pending={<RulesWait locale={locale} />}>
      {query.isFetchedAfterMount && rows?.map(row => <RecordRow key={row.id} icon={ShieldAlert} label={row.name}
        meta={<><span data-level={row.resulting_severity}>{t("severity")} {row.resulting_severity.toLocaleString(locale.locale)}</span><span>{t(row.is_active ? "ACTIVE" : "inactive")}</span></>}
        expanded={selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}>
        {row.id === selected && <>
          <bdi className="text-sm">{row.description}</bdi>
          <Facts row={row} locale={locale} />
          <bdi className="rounded-lg bg-field p-3 text-sm">{row.warning_template}</bdi>
          {fresh && <Editor api={api} locale={locale} row={row} />}
        </>}
      </RecordRow>)}
    </Results>
    {fresh && <details className="group rounded-lg border border-border text-sm">
      <summary className="flex min-block-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-4 font-medium text-fg-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent">
        {t("ruleCodes")}<ChevronDown aria-hidden className="block-4 inline-4 motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      <dl className="grid gap-4 border-bs border-border p-4 md:grid-cols-3">
        {kinds.map(kind => <div className="grid content-start gap-2" key={kind}>
          <dt className="font-semibold">{t(kind)}</dt>
          {operands[kind].map(code => <dd className="flex flex-wrap items-baseline justify-between gap-x-3" key={code}>
            {t(code)} <code className="text-xs text-fg-muted">{code}</code></dd>)}
        </div>)}
      </dl>
    </details>}
  </>;
}
