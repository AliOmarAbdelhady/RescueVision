import { Layers } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import {
  ingest, intent, storageOrigin, transfers,
  type BatchFile, type BatchSummary, type Gateway, type Ingest, type Profile, type Scope,
} from "@rescuevision/api";
import { Action, Command, RecoveryBoundary } from "@rescuevision/ui";
import { ascii, describe, fill, Results, useCommand, value } from "../common";
import { pick, point, pointFields, type Locale } from "../incidents/manage";
import { hasher } from "./hash";
import { LeftOut, Picker, size } from "./picker";
import type { Picked, Selection } from "./selection";
import { useUploads } from "./tray";

interface IncidentRef { id: string; name: string; code: string }
interface Props {
  client: Gateway; scope: Scope; user: Profile; locale: Locale;
  incident: IncidentRef; canUpload: boolean; canAnalyze: boolean;
  hashFile?: (file: File, signal: AbortSignal) => Promise<string>;
}

const batchNameSchema = z.string().trim().min(1).max(480).refine(v => /[^\p{Cc}]/u.test(v));
const altitude = z.preprocess(ascii, z.string().regex(/^(-?\d{1,5}(\.\d{1,3})?)?$/)
  .refine(v => v === "" || (Number(v) >= -500 && Number(v) <= 20000)));
const decisions = ["CONFIRMED", "CORRECTED", "REJECTED"] as const;
const positiveInt = z.preprocess(ascii, z.string().regex(/^\d{1,16}$/).refine(v => Number.isSafeInteger(Number(v)) && Number(v) > 0));
const waitingStates = new Set(["WAITING_MODEL", "WAITING_CAPABILITY", "WAITING_INPUT"]);

const workerHash = hasher();
function defaultHash(file: File, signal: AbortSignal) {
  return workerHash.hash(file, signal);
}

function BatchFiles({ api, locale, batch, canEdit }: { api: Ingest; locale: Locale; batch: BatchSummary; canEdit: boolean }) {
  const { t } = locale;
  const [exceptionsOnly, toggleExceptions] = useState(false);
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const query = api.useFiles(batch.id, exceptionsOnly);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("ingestFilesList")}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">{t("ingestFilesList")}</h4>
      <Action variant="secondary" label={t(exceptionsOnly ? "ingestAllFiles" : "ingestExceptionsOnly")}
        onPress={() => { toggleExceptions(!exceptionsOnly); }} />
    </div>
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(file => <article key={file.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <bdi className="font-mono">{file.relative_path}</bdi>
          <span className="tabular-nums text-fg-muted">{size(locale, file.size_bytes)}</span>
        </div>
        <p>{file.media_kind} · {file.state}{file.skip_reason ? ` · ${t(`skip_${file.skip_reason}`)}` : ""}</p>
        {canEdit && file.state !== "VERIFIED" && <div className="flex flex-wrap gap-2">
          <Command {...command} label={t("ingestFixFile")} inputs={[
            ...pointFields(t),
            { key: "altitude_m", label: t("imageAltitude"), limit: 12, schema: altitude },
            { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
          ]} run={async values => {
            const [lon, lat] = point(t, values);
            const alt = altitude.parse(values.altitude_m);
            const body = {
              lat, lon, ...(alt !== "" ? { altitude_m: Number(alt) } : {}),
              reason: value(values, "reason"), revision: batch.revision,
            };
            await attempt.send({ file: file.id, body }, key => api.correctFile(batch.id, file.id, body, key));
            return t("done");
          }} />
          <Command {...command} label={t("ingestExcludeFile")} inputs={[
            { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
          ]} run={async values => {
            const body = { exclude: true, reason: value(values, "reason"), revision: batch.revision };
            await attempt.send({ file: file.id, body }, key => api.correctFile(batch.id, file.id, body, key));
            return t("done");
          }} />
        </div>}
      </article>)}
    </Results>
  </section>;
}

function BatchPipeline({ api, locale, batch, canAnalyze }: { api: Ingest; locale: Locale; batch: BatchSummary; canAnalyze: boolean }) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const query = api.useSteps(batch.id);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  const hasWaiting = batch.state === "WAITING" || Boolean(rows?.some(step => waitingStates.has(step.state)));
  return <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("ingestPipeline")}>
    <h4 className="font-semibold">{t("ingestPipeline")}</h4>
    {hasWaiting && <p role="status" className="border-s-2 border-severity-moderate ps-3 text-sm font-medium">{t("ingestWaitingNotice")}</p>}
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(step => <article key={step.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{t(`stage_${step.stage}`)}</strong>
          <span className={waitingStates.has(step.state) ? "font-semibold text-severity-moderate" : "text-fg-muted"}>
            {t(`step_${step.state}`)}
          </span>
        </div>
        {step.units_total > 0 && <p className="tabular-nums text-fg-muted">
          {fill(t("ingestStepUnits"), {
            done: step.units_done.toLocaleString(locale.locale),
            total: step.units_total.toLocaleString(locale.locale),
          })}
        </p>}
        {step.blocker_codes.length > 0 && <p className="text-severity-moderate">
          {step.blocker_codes.map(code => t(`blocker_${code}`)).join(" · ")}
        </p>}
        {step.reason_code && <p className="text-fg-muted"><bdi>{step.reason_code}</bdi></p>}
        {canAnalyze && step.state === "FAILED" && <Command {...command} label={t("ingestStepRetry")} run={async () => {
          await attempt.send({ step: step.id, attempt: step.attempt }, key => api.retryStep(batch.id, step.id, step.attempt, key));
          return t("done");
        }} />}
      </article>)}
    </Results>
  </section>;
}

function BatchArtifacts({ api, locale, batch, canReview }: { api: Ingest; locale: Locale; batch: BatchSummary; canReview: boolean }) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const query = api.useArtifacts(batch.id);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("ingestArtifacts")}>
    <h4 className="font-semibold">{t("ingestArtifacts")}</h4>
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(item => <article key={item.id} className="grid gap-1 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere">
        <strong>{t(`artifact_${item.kind}`)}</strong>
        <p className="tabular-nums text-fg-muted">{size(locale, item.size_bytes)}</p>
        <time className="text-fg-muted tabular-nums" dateTime={item.created_at}>
          {new Date(item.created_at).toLocaleString(locale.locale)}
        </time>
      </article>)}
    </Results>
    {canReview && <Command {...command} label={t("ingestProposalReview")} inputs={[
      { key: "proposal_id", label: t("ingestProposalId"), limit: 36, schema: z.uuid() },
      { key: "version", label: t("ingestProposalVersion"), limit: 16, schema: positiveInt },
      pick(t, "decision", t("detectionDecision"), decisions),
      { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.union([z.literal(""), z.string().trim().min(3).max(500)]) },
    ]} run={async values => {
      const decision = z.enum(decisions).parse(values.decision);
      const proposalId = z.uuid().parse(values.proposal_id);
      const version = Number(positiveInt.parse(values.version));
      const trimmed = (values.reason ?? "").trim();
      const body = { decision, version, ...(trimmed ? { reason: trimmed } : {}) };
      await attempt.send({ proposalId, body }, key => api.reviewProposal(batch.id, proposalId, body, key));
      return t("done");
    }} />}
  </section>;
}

function UploadSection({ api, locale, batch, incident, existing, hashFile }: {
  api: Ingest; locale: Locale; batch: BatchSummary; incident: IncidentRef;
  existing: BatchFile[]; hashFile: (file: File, signal: AbortSignal) => Promise<string>;
}) {
  const { t } = locale;
  const uploads = useUploads();
  const [selection, setSelection] = useState<Selection>();
  const [busy, wait] = useState(false);
  const [failure, fail] = useState<string>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const needsReselect = batch.state === "UPLOADING" && existing.some(f => f.state !== "VERIFIED");

  async function start() {
    if (!selection?.files.length || !origin || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    fail(undefined);
    try {
      const hashed: { clientId: string; picked: Picked; sha256: string }[] = [];
      for (const picked of selection.files) {
        const digest = await hashFile(picked.file, controller.signal);
        hashed.push({ clientId: crypto.randomUUID(), picked, sha256: digest });
      }
      const bySha = new Map(existing.map(f => [f.sha256, f]));
      const toRegister = hashed.filter(h => !bySha.has(h.sha256));
      const chunkMax = batch.max_files_per_request || 100;
      let revision = batch.revision;
      const serverFiles = new Map<string, { file: BatchFile; picked: Picked }>();
      for (const h of hashed) {
        const match = bySha.get(h.sha256);
        if (match && match.state !== "VERIFIED") serverFiles.set(match.id, { file: match, picked: h.picked });
      }
      for (let i = 0; i < toRegister.length; i += chunkMax) {
        const slice = toRegister.slice(i, i + chunkMax);
        const receipt = await api.addFiles(batch.id, {
          revision,
          entries: slice.map(item => ({
            client_id: item.clientId, relative_path: item.picked.path,
            size_bytes: item.picked.file.size, sha256: item.sha256,
            mime_type: item.picked.file.type || null,
          })),
        }, crypto.randomUUID());
        revision = receipt.revision;
        for (const registered of receipt.items) {
          const match = slice.find(item => item.clientId === registered.client_id);
          if (match) serverFiles.set(registered.id, { file: registered, picked: match.picked });
        }
      }

      const work = [...serverFiles.values()];
      if (!work.length) {
        setSelection(undefined);
        return;
      }
      const metaByPath = new Map(work.map(item => [item.picked.path, item.file]));
      const queue = transfers<Picked>(async (picked, signal, acknowledged) => {
        const meta = metaByPath.get(picked.path);
        if (!meta) return;
        await api.uploadFile(batch.id, meta.id, picked.file, meta.sha256, origin, signal, acknowledged);
      }, { lanes: batch.max_concurrent_files || 4 });
      queue.add(work.map(item => ({ id: item.file.id, value: item.picked, size: item.picked.file.size })));
      uploads.add({
        id: batch.id, name: batch.name, incident: { name: incident.name, code: incident.code },
        queue, cancel: async () => { await api.cancel(batch.id, revision, crypto.randomUUID()); },
      });
      setSelection(undefined);
    } catch (error) {
      if (!controller.signal.aborted) fail(describe(locale, error).message);
    } finally {
      active.current = null;
      wait(false);
    }
  }

  return <div className="grid gap-3">
    {needsReselect && <p role="status" className="text-sm text-fg-muted">{t("ingestReselectHelp")}</p>}
    {!origin ? <p className="text-sm text-fg-muted">{t("uploadOrigin")}</p> : <>
      <Picker locale={locale} disabled={busy} choose={setSelection} />
      {selection && <>
        <p className="text-sm tabular-nums">{fill(t("ingestChosen"), {
          count: selection.files.length.toLocaleString(locale.locale),
          size: size(locale, selection.files.reduce((sum, item) => sum + item.file.size, 0)),
        })}</p>
        <LeftOut skipped={selection.skipped} locale={locale} />
        <div className="flex flex-wrap gap-2">
          {selection.files.length > 0 && <Action disabled={busy}
            label={t(busy ? "loading" : needsReselect ? "ingestReselect" : "ingestStartUpload")}
            onPress={() => { void start(); }} />}
          <Action variant="secondary" disabled={busy} label={t("ingestClear")} onPress={() => { setSelection(undefined); }} />
        </div>
      </>}
    </>}
    {failure && <p role="alert">{failure}</p>}
  </div>;
}

function BatchDetail({ api, locale, incident, id, canUpload, canAnalyze, canReview, hashFile }: {
  api: Ingest; locale: Locale; incident: IncidentRef; id: string;
  canUpload: boolean; canAnalyze: boolean; canReview: boolean;
  hashFile: (file: File, signal: AbortSignal) => Promise<string>;
}) {
  const { t } = locale;
  const query = api.useBatch(id);
  const filesQuery = api.useFiles(id, false);
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const row = query.isSuccess ? query.data : undefined;
  const existingFiles = useMemo(() => filesQuery.data?.pages.flatMap(p => p.items) ?? [], [filesQuery.data]);
  const actions = new Set(row?.allowed_actions ?? []);
  return <Results query={query} locale={locale}>
    {row && <div className="grid gap-4 rounded-lg border border-border bg-field p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-base"><bdi>{row.name}</bdi></strong>
        <span className="rounded-md bg-surface-raised px-3 py-1 text-sm font-medium">{t(`batch_${row.state}`)}</span>
      </div>
      <p className="text-sm tabular-nums text-fg-muted">{fill(t("ingestCounts"), {
        total: row.counts.total_files.toLocaleString(locale.locale),
        uploaded: row.counts.uploaded_files.toLocaleString(locale.locale),
        verified: row.counts.verified_files.toLocaleString(locale.locale),
        skipped: row.counts.skipped_files.toLocaleString(locale.locale),
      })}</p>
      <div className="flex flex-wrap gap-2">
        {canUpload && actions.has("EDIT") && <Command {...command} label={t("ingestRename")} inputs={[
          { key: "name", label: t("ingestBatchName"), initial: row.name, limit: 480, schema: batchNameSchema },
        ]} run={async values => {
          const body = { name: value(values, "name"), revision: row.revision };
          await attempt.send({ id: row.id, body }, key => api.edit(row.id, body, key));
          return t("done");
        }} />}
        {canUpload && actions.has("PREFLIGHT") && <Command {...command} label={t("ingestPreflight")} run={async () => {
          await attempt.send({ id: row.id, revision: row.revision, op: "preflight" }, key => api.preflight(row.id, row.revision, key));
          return t("done");
        }} />}
        {canAnalyze && actions.has("ANALYZE") && row.plan_digest && <Command {...command} primary label={t("ingestAnalyze")} run={async () => {
          const digest = row.plan_digest;
          if (!digest) return t("done");
          const body = { plan_digest: digest, revision: row.revision };
          await attempt.send({ id: row.id, body }, key => api.analyze(row.id, body, key));
          return t("done");
        }} />}
        {canAnalyze && actions.has("RESUME") && <Command {...command} label={t("ingestResumeBatch")} run={async () => {
          await attempt.send({ id: row.id, revision: row.revision, op: "resume" }, key => api.resume(row.id, row.revision, key));
          return t("done");
        }} />}
        {(canUpload || canAnalyze) && actions.has("CANCEL") && <Command {...command} label={t("ingestCancelBatch")} run={async () => {
          await attempt.send({ id: row.id, generation: row.revision, op: "cancel" }, key => api.cancel(row.id, row.revision, key));
          return t("done");
        }} />}
      </div>
      {canUpload && (actions.has("ADD_FILES") || row.state === "UPLOADING" || row.state === "DRAFT") &&
        <UploadSection api={api} locale={locale} batch={row} incident={incident} existing={existingFiles} hashFile={hashFile} />}
      <RecoveryBoundary locale={locale}>
        <BatchFiles api={api} locale={locale} batch={row} canEdit={canUpload && actions.has("EDIT")} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <BatchPipeline api={api} locale={locale} batch={row} canAnalyze={canAnalyze} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <BatchArtifacts api={api} locale={locale} batch={row} canReview={canReview} />
      </RecoveryBoundary>
    </div>}
  </Results>;
}

export default function BatchesPanel({ client, scope, user, locale, incident, canUpload, canAnalyze, hashFile = defaultHash }: Props) {
  const { t } = locale;
  const [api] = useState(() => ingest(client, scope, incident.id));
  const [selected, select] = useState<string>();
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const query = api.useBatches();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  const canReview = user.permissions.includes("case.verify") || user.permissions.includes("assessment.review");
  return <section aria-label={t("ingestBatches")} className="grid min-inline-0 gap-3 wrap-anywhere">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-xl font-semibold">
        <Layers aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
        {t("ingestBatches")}
      </h3>
      <p className="text-sm text-fg-muted"><bdi>{incident.name}</bdi> · <bdi className="font-mono">{incident.code}</bdi></p>
    </div>
    {canUpload && <Command {...command} primary label={t("ingestNewBatch")} inputs={[
      { key: "name", label: t("ingestBatchName"), limit: 480, schema: batchNameSchema },
    ]} run={async values => {
      const name = value(values, "name");
      const created = await attempt.send({ name }, key => api.create(name, key));
      select(created.id);
      return t("done");
    }} />}
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 rounded-lg bg-surface-raised p-3">
        <Action expanded={selected === row.id} variant="secondary" label={row.name}
          onPress={() => { select(selected === row.id ? undefined : row.id); }} />
        <p className="text-sm font-medium">{t(`batch_${row.state}`)}</p>
        <p className="text-sm tabular-nums text-fg-muted">{fill(t("ingestCounts"), {
          total: row.counts.total_files.toLocaleString(locale.locale),
          uploaded: row.counts.uploaded_files.toLocaleString(locale.locale),
          verified: row.counts.verified_files.toLocaleString(locale.locale),
          skipped: row.counts.skipped_files.toLocaleString(locale.locale),
        })}</p>
        {selected === row.id && <BatchDetail api={api} locale={locale} incident={incident} id={row.id}
          canUpload={canUpload} canAnalyze={canAnalyze} canReview={canReview} hashFile={hashFile} />}
      </article>)}
    </Results>
  </section>;
}
