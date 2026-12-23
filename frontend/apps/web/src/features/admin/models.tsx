import { RecordRow } from "../record";
import { Pencil, Plus, Power, Cpu } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { Gateway } from "@rescuevision/api";
import { datasets, digest, models, scores, type Model } from "@rescuevision/api/src/imagery";
import { Command, Invalid } from "@rescuevision/ui";
import { Results, text, useCommand, value, type AdminProps } from "../common";
import { pick, type Locale } from "../incidents/manage";
import { ModelsWait } from "./ghosts";

const tasks = ["BUILDING_SEGMENTATION", "DAMAGE_CLASSIFICATION", "CHANGE_DETECTION", "PERSON_DETECTION",
  "PERSON_TRACKING", "ROAD_CONDITION", "HAZARD_SEGMENTATION", "FIRE_SMOKE_DETECTION", "IMAGE_EMBEDDING"] as const;
const uri = z.string().max(512).regex(/^models\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.onnx$/);
function json<T>(schema: z.ZodType<T>) {
  return z.string().transform((raw, ctx) => {
    try { return JSON.parse(raw) as unknown; }
    catch { ctx.addIssue({ code: "custom", message: "JSON" }); return z.NEVER; }
  }).pipe(schema);
}
interface Props { api: ReturnType<typeof models>; locale: Locale }
function Register({ api, locale }: Props) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <Command icon={Plus} {...command} label={t("modelRegister")} inputs={[text("name", t("name"), "", 100),
    { ...text("version", t("modelVersion"), "", 40), schema: z.string().regex(/^[A-Za-z0-9_.-]{1,40}$/) },
    pick(t, "task", t("modelTask"), tasks), text("architecture", t("modelArchitecture"))]}
    run={async input => {
      await api.register({ name: value(input, "name"), version: value(input, "version"),
        architecture: value(input, "architecture"), task: z.enum(tasks).parse(input.task) });
      return t("done");
    }} />;
}

function Evidence({ api, locale, row }: Props & { row: Model }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  return <>
    <p className="text-sm text-fg-muted">{t("modelEvidenceHelp")}</p>
    <Command icon={Pencil} {...command} label={t("modelEdit")} inputs={[
      { key: "weights_uri", label: t("modelWeights"), schema: z.union([z.literal(""), uri]), limit: 512 },
      { key: "weights_sha256", label: t("modelDigest"), schema: z.union([z.literal(""), digest]), limit: 64 },
      { key: "metrics", label: t("modelMetrics"), schema: z.union([z.literal(""), json(scores)]), limit: 12000 },
      { key: "training_datasets", label: t("modelDatasets"), schema: z.union([z.literal(""), json(datasets)]), limit: 2400 },
    ]} run={async input => {
      if (Boolean(input.weights_uri) !== Boolean(input.weights_sha256)) throw new Invalid({ weights_sha256: t("invalidField") });
      const patch = { ...(input.weights_uri && { weights_uri: input.weights_uri, weights_sha256: input.weights_sha256 }),
        ...(input.metrics && { metrics: json(scores).parse(input.metrics) }),
        ...(input.training_datasets && { training_datasets: json(datasets).parse(input.training_datasets) }) };
      if (!Object.keys(patch).length) throw new Invalid({ metrics: t("unchangedAdmin") });
      await api.update(row.id, patch);
      return t("done");
    }} />
  </>;
}

function Review({ api, locale, row, refresh }: Props & { row: Model; refresh: () => Promise<Model | undefined> }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const parsed = scores.safeParse(row.metrics);
  return <>
    <dl className="grid min-inline-0 gap-3 text-sm @md:grid-cols-2">
      <div><dt className="text-fg-muted">{t("modelTask")}</dt><dd className="font-semibold">{t(row.task)}</dd></div>
      <div><dt className="text-fg-muted">{t("modelArchitecture")}</dt><dd><bdi>{row.architecture}</bdi></dd></div>
      {!!row.training_datasets.length && <div className="col-span-full">
        <dt className="text-fg-muted">{t("modelDatasets")}</dt>
        <dd className="flex flex-wrap gap-2">{row.training_datasets.map((item, index) =>
          <bdi className="rounded-md bg-field px-2 py-1" key={index}>{item}</bdi>)}</dd>
      </div>}
      {row.weights_sha256 && <div className="col-span-full">
        <dt className="text-fg-muted">{t("modelDigest")}</dt>
        <dd className="font-mono text-xs wrap-anywhere"><bdi dir="ltr">{row.weights_sha256}</bdi></dd>
      </div>}
    </dl>
    {parsed.success && <div className="grid gap-2 rounded-lg bg-field p-3">
      <h4>{t("modelMetrics")}</h4>
      <dl className="grid gap-3 text-sm @md:grid-cols-2">
        {Object.entries(parsed.data).map(([name, score]) => <div key={name} className="flex flex-wrap justify-between gap-2">
          <dt><bdi>{name}</bdi></dt><dd className="font-mono font-semibold"><bdi>{score}</bdi></dd>
        </div>)}
      </dl>
    </div>}
    {!row.is_active && <>
      <Evidence api={api} locale={locale} row={row} />
      {parsed.success && row.weights_sha256 ? <Command icon={Power} {...command} label={t("modelActivate")} inputs={[
        { key: "version", label: t("modelVersion"), limit: 40, schema: z.literal(row.version) },
        { key: "digest", label: t("modelRepeat"), limit: 64, schema: z.literal(row.weights_sha256) },
        { ...pick(t, "review", t("modelConfirm"), ["yes", "no"]), schema: z.literal("yes") },
      ]} run={async () => {
        const current = await refresh();
        if (!mounted.current || !current || current.is_active || JSON.stringify(current) !== JSON.stringify(row)) {
          throw new Invalid({ digest: t("modelChanged") });
        }
        await api.activate(current);
        return t("done");
      }} /> : <p role="status">{t("errors.model_incomplete")}</p>}
    </>}
  </>;
}

export default function Models({ client, user, locale }: Omit<AdminProps, "api"> & { client: Gateway }) {
  const { t } = locale;
  const api = models(client, { channel: "web", actor: user.id, agency: user.agency?.id });
  const query = api.useList();
  const [selected, select] = useState<string>();
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <>
    {rows && <Register api={api} locale={locale} />}
    <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={rows?.length === 0} pending={<ModelsWait locale={locale} />}>
      {rows?.map(row => <RecordRow key={row.id} icon={Cpu} label={row.name + " · " + row.version}
        meta={t(row.is_active ? "ACTIVE" : "inactive")}
        expanded={selected === row.id} toggle={() => { select(selected === row.id ? undefined : row.id); }}>
        {selected === row.id && <Review api={api} locale={locale} row={row} refresh={async () => {
          const fresh = await query.refetch();
          return fresh.isSuccess ? fresh.data.pages.flatMap(page => page.items).find(item => item.id === row.id) : undefined;
        }} />}
      </RecordRow>)}
    </Results>
  </>;
}
