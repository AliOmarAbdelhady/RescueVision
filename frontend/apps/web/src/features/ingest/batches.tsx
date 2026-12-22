import { coordinates, groupLabel, groupReason, stepReason } from "@rescuevision/i18n";
import { Ban, Box, Check, CircleMinus, CircleX, Download, FolderOpen, ImageIcon, Layers2, ListChecks, ListFilter, Pencil, Play, Plus, RefreshCw, ScanSearch, Upload, X, Layers } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { z } from "zod";
import {
  ingest, intent, storageOrigin, transfers,
  type BatchArtifact, type BatchFile, type BatchSummary, type Gateway, type Ingest, type Profile, type Scope,
} from "@rescuevision/api";
import { PreviewImage, Skeleton, Action, Command, Select, RecoveryBoundary } from "@rescuevision/ui";
import { ascii, describe, fill, Results, useCommand, value } from "../common";
import { download } from "../incidents/download";
import { point, pointFields, type Locale } from "../incidents/manage";
import { hasher } from "./hash";
import { LeftOut, Picker, size } from "./picker";
import type { Picked, Selection } from "./selection";
import { useUploads } from "./tray";

const Mosaic = lazy(() => import("../incidents/mosaic"));
const Mesh = lazy(() => import("../incidents/mesh"));

interface IncidentRef { id: string; name: string; code: string }
interface Props {
  client: Gateway; scope: Scope; user: Profile; locale: Locale;
  incident: IncidentRef; canUpload: boolean; canAnalyze: boolean;
  hashFile?: (file: File, signal: AbortSignal) => Promise<string>;
}

const batchNameSchema = z.string().trim().min(1).max(480).refine(v => /[^\p{Cc}]/u.test(v));
const altitude = z.preprocess(ascii, z.string().regex(/^(-?\d{1,5}(\.\d{1,3})?)?$/)
  .refine(v => v === "" || (Number(v) >= -500 && Number(v) <= 20000)));
const waitingStates = new Set(["WAITING_MODEL", "WAITING_CAPABILITY", "WAITING_INPUT"]);
const needsUploadStates = new Set<BatchFile["state"]>(["DECLARED", "UPLOADING"]);
const productTargets = ["", "ORTHOMOSAIC", "MESH_3D_TILES"] as const;
type ProductTarget = typeof productTargets[number];

const knownMediaKinds = new Set(["PHOTO", "VIDEO", "GEOTIFF", "ARCHIVE", "TILE_ARCHIVE", "UNKNOWN"]);
function mediaKindLabel(t: Locale["t"], code: string) {
  if (knownMediaKinds.has(code)) {
    return t(`fileKind_${code as "PHOTO" | "VIDEO" | "GEOTIFF" | "ARCHIVE" | "TILE_ARCHIVE" | "UNKNOWN"}`);
  }
  return t("fileKind_UNKNOWN");
}

const knownSkipReasons = new Set([
  "duplicate_file", "unsupported_type", "corrupt_media", "missing_gps",
  "outside_incident_area", "size_limit_exceeded", "pixel_limit_exceeded", "archive_invalid", "excluded_by_user",
]);
function skipReasonLabel(t: Locale["t"], code: string) {
  if (knownSkipReasons.has(code)) {
    return t(`skip_${code as "duplicate_file" | "unsupported_type" | "corrupt_media" | "missing_gps" | "outside_incident_area" | "size_limit_exceeded" | "pixel_limit_exceeded" | "archive_invalid" | "excluded_by_user"}`);
  }
  return t("skip_unreadable");
}

const proposalStates = { PENDING: "gradePending", CONFIRMED: "CONFIRMED", CORRECTED: "CORRECTED", REJECTED: "REJECTED" } as const;
const knownProposalKinds = new Set(["PERSON_DETECTION", "BUILDING_DAMAGE", "HAZARD_DETECTION"]);
function proposalKindLabel(t: Locale["t"], kind: string) {
  if (knownProposalKinds.has(kind)) {
    return t(`proposalKind_${kind as "PERSON_DETECTION" | "BUILDING_DAMAGE" | "HAZARD_DETECTION"}`);
  }
  return t("proposalKind_UNKNOWN");
}
const percent = (n: number, locale: Locale) => n.toLocaleString(locale.locale, { style: "percent", maximumFractionDigits: 1 });
const noopSubscribe = () => () => undefined;
const emptySnapshot = () => undefined;

function useBatchUploading(id: string) {
  const uploads = useUploads();
  const trayRows = useSyncExternalStore(uploads.subscribe, uploads.rows);
  const trayRow = trayRows.find(u => u.id === id);
  const snapshot = useSyncExternalStore(
    trayRow ? trayRow.queue.subscribe : noopSubscribe,
    trayRow ? trayRow.queue.snapshot : emptySnapshot,
  );
  return Boolean(snapshot && (snapshot.counts.failed > 0 || snapshot.counts.waiting > 0 || snapshot.counts.sending > 0));
}

const workerHash = hasher();
function defaultHash(file: File, signal: AbortSignal) {
  return workerHash.hash(file, signal);
}

function BatchFiles({ api, locale, batch, canEdit }: { api: Ingest; locale: Locale; batch: BatchSummary; canEdit: boolean }) {
  const { t } = locale;
  const [exceptionsOnly, toggleExceptions] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkNotice, setBulkNotice] = useState<string>();
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const query = api.useFiles(batch.id, exceptionsOnly);
  const rows = useMemo(() => query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined, [query.isSuccess, query.data]);
  const editableIds = useMemo(() => (rows ?? []).map(f => f.id), [rows]);
  const membership = useMemo(() => {
    const groups = new Map<string, number>();
    batch.groups?.forEach((group, index) => {
      for (const id of group.file_ids) groups.set(id, index + 1);
    });
    return groups;
  }, [batch.groups]);
  const activeSelected = useMemo(() => selectedIds.filter(id => editableIds.includes(id)), [selectedIds, editableIds]);

  function toggleOne(id: string) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
  }

  async function runBulk(apply: (fileId: string, revision: number) => Promise<{ batch_revision: number }>) {
    const targets = activeSelected.slice(0, 25);
    setBulkNotice(undefined);
    let done = 0;
    try {
      let revision = (await api.getBatch(batch.id)).revision;
      for (const fileId of targets) {
        const result = await apply(fileId, revision);
        revision = result.batch_revision;
        done += 1;
      }
      setSelectedIds([]);
      return t("done");
    } catch (error) {
      setSelectedIds(targets.slice(done));
      if (done > 0) {
        setBulkNotice(fill(t("ingestBulkPartial"), {
          done: done.toLocaleString(locale.locale),
          total: targets.length.toLocaleString(locale.locale),
        }));
      }
      throw error;
    }
  }

  return <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("ingestFilesList")}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">{t("ingestFilesList")}</h4>
      <Action icon={ListFilter} variant="secondary" label={t(exceptionsOnly ? "ingestAllFiles" : "ingestExceptionsOnly")}
        onPress={() => { setSelectedIds([]); setBulkNotice(undefined); toggleExceptions(!exceptionsOnly); }} />
    </div>
    {bulkNotice && <p role="status" className="text-sm font-medium text-severity-moderate">{bulkNotice}</p>}
    {canEdit && editableIds.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <Action icon={ListChecks} variant="secondary" label={t("ingestSelectAll")} onPress={() => { setSelectedIds(editableIds.slice(0, 25)); }} />
      {Array.from(new Set(editableIds.map(id => membership.get(id)))).map(number => number && <Action icon={Check} key={number}
        variant="secondary" label={fill(t("ingestSelectGroup"), { number: number.toLocaleString(locale.locale) })}
        onPress={() => { setSelectedIds(editableIds.filter(id => membership.get(id) === number).slice(0, 25)); }} />)}
      {activeSelected.length > 0 && <>
        <Action icon={X} variant="secondary" label={t("ingestClearSelected")} onPress={() => { setSelectedIds([]); }} />
        <p className="text-sm font-medium tabular-nums">{fill(t("ingestSelectedCount"), { count: activeSelected.length.toLocaleString(locale.locale) })}</p>
      </>}
    </div>}
    {canEdit && activeSelected.length > 0 && <div className="flex flex-wrap gap-2">
      <Command icon={Check} {...command} label={t("ingestApplySelected")} inputs={[
        ...pointFields(t),
        { key: "altitude_m", label: t("imageAltitude"), limit: 12, schema: altitude },
        { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
      ]} run={async values => {
        const [lon, lat] = point(t, values);
        const alt = altitude.parse(values.altitude_m);
        const reason = value(values, "reason");
        return runBulk((fileId, revision) => api.correctFile(batch.id, fileId, {
          lat, lon, ...(alt !== "" ? { altitude_m: Number(alt) } : {}), reason, revision,
        }, crypto.randomUUID()));
      }} />
      <Command icon={CircleMinus} destructive {...command} label={t("ingestExcludeSelected")} inputs={[
        { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
      ]} run={async values => {
        const reason = value(values, "reason");
        return runBulk((fileId, revision) => api.correctFile(batch.id, fileId, { exclude: true, reason, revision }, crypto.randomUUID()));
      }} />
    </div>}
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(file => <article key={file.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {canEdit && <input type="checkbox" aria-label={`${t("ingestSelectFile")} ${file.relative_path}`}
              disabled={activeSelected.length >= 25 && !activeSelected.includes(file.id)} checked={activeSelected.includes(file.id)} onChange={() => { toggleOne(file.id); }} />}
            <bdi className="font-mono">{file.relative_path}</bdi>
          </div>
          <span className="tabular-nums text-fg-muted">{size(locale, file.size_bytes)}</span>
        </div>
        {membership.has(file.id) && <p>{fill(t("ingestFileGroup"), { number: (membership.get(file.id) ?? 0).toLocaleString(locale.locale) })}</p>}
        <p>{t(`fileKind_${file.media_kind}`)} · {t(`fileState_${file.state}`)}{file.skip_reason ? ` · ${t(`skip_${file.skip_reason}`)}` : ""}</p>
        {canEdit && <div className="flex flex-wrap gap-2">
          <Command icon={Pencil} compact {...command} label={t("ingestFixFile")} inputs={[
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
          <Command icon={CircleMinus} destructive {...command} label={t("ingestExcludeFile")} inputs={[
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
        {step.reason_code && <p className="text-fg-muted">{stepReason(t, step.reason_code)}</p>}
        {canAnalyze && step.stage !== "PREFLIGHT" && step.state === "FAILED" && <Command icon={RefreshCw} {...command} label={t("ingestStepRetry")} run={async () => {
          await attempt.send({ step: step.id, attempt: step.attempt }, key => api.retryStep(batch.id, step.id, step.attempt, key));
          return t("done");
        }} />}
      </article>)}
    </Results>
  </section>;
}

function ArtifactActions({ api, locale, item }: { api: Ingest; locale: Locale; item: BatchArtifact }) {
  const { t } = locale;
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const [preview, toggle] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState<string>();
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => { running.current?.abort(); }, []);
  if (!item.download_url) return null;
  if (!origin) return <p className="text-sm text-fg-muted">{t("uploadOrigin")}</p>;
  const mesh = item.kind === "MESH_3D_TILES";
  const mosaic = item.kind === "ORTHOMOSAIC";
  function save() {
    if (!origin || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    fail(undefined);
    wait(true);
    api.downloadArtifact(origin, item, controller.signal).then(blob => {
      if (!controller.signal.aborted) download(blob, item.id + (mesh ? ".zip" : ".tif"));
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, cause).message);
    }).finally(() => { running.current = null; wait(false); });
  }
  return <div className="grid gap-2">
    <div className="flex flex-wrap gap-2">
      <Action icon={Download} variant="secondary" disabled={busy} label={t(busy ? "loading" : "rasterDownload")} onPress={save} />
      {(mesh || mosaic) && origin === window.location.origin && <Action icon={preview ? X : mesh ? Box : Layers2} variant="secondary"
        label={t(mesh ? (preview ? "meshClose" : "meshTitle") : (preview ? "mosaicClose" : "mosaicTitle"))}
        onPress={() => { toggle(!preview); }} />}
    </div>
    {preview && (mesh || mosaic) && <RecoveryBoundary locale={locale}>
      <Suspense fallback={<Skeleton shape="scene" label={t("loading")} />}>
        {mesh
          ? <Mesh locale={locale} open={signal => api.previewArtifact(origin, item, signal)} />
          : <Mosaic locale={locale} open={signal => api.previewArtifact(origin, item, signal)} />}
      </Suspense>
    </RecoveryBoundary>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function SourcePreview({ api, locale, batchId, fileId, label }: { api: Ingest; locale: Locale; batchId: string; fileId: string; label: string }) {
  const { t } = locale;
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const [open, toggle] = useState(false);
  const [url, setUrl] = useState<string>();
  const [failure, fail] = useState<string>();
  useEffect(() => {
    if (!open || !origin) return;
    const controller = new AbortController();
    let local: string | undefined;
    api.sourceImage(origin, batchId, fileId, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      local = URL.createObjectURL(blob);
      setUrl(local);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) fail(describe(locale, error).message);
    });
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [api, batchId, fileId, locale, open, origin]);
  if (!origin) return <p>{t("uploadOrigin")}</p>;
  return <div className="grid gap-2">
    <Action icon={open ? X : ImageIcon} variant="secondary" label={t(open ? "ingestCloseSource" : "ingestOpenSource")} onPress={() => {
      fail(undefined);
      setUrl(undefined);
      toggle(!open);
    }} />
    {open && failure && <p role="alert">{failure}</p>}
    {open && !failure && <PreviewImage label={t("loading")} src={url} alt={label} onError={() => { fail(t("errors.unknown")); }} />}
  </div>;
}

function BatchProposals({ api, locale, batch, canReview, fileNames }: {
  api: Ingest; locale: Locale; batch: BatchSummary; canReview: boolean; fileNames: ReadonlyMap<string, string>;
}) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const query = api.useProposals(batch.id);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("ingestProposals")}>
    <h4 className="font-semibold">{t("ingestProposals")}</h4>
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(item => {
        const sourceName = item.source_file_id ? (fileNames.get(item.source_file_id) ?? t("ingestSourceUnknown")) : undefined;
        return <article key={item.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong>{proposalKindLabel(t, item.kind)} · {t(proposalStates[item.review_state])}</strong>
            {item.confidence !== null && <span className="tabular-nums font-medium">{percent(item.confidence, locale)}</span>}
          </div>
          {item.model_name && <p className="font-mono text-fg-muted"><bdi>{item.model_name}{item.model_version ? ` · ${item.model_version}` : ""}</bdi></p>}
          {sourceName && <p className="text-fg-muted">
            <bdi className="font-mono">{sourceName}</bdi>
            {item.frame_index !== null ? ` · ${fill(t("ingestSourceFrame"), { frame: item.frame_index.toLocaleString(locale.locale) })}` : ""}
          </p>}
          {item.source_file_id && <SourcePreview api={api} locale={locale} batchId={batch.id} fileId={item.source_file_id} label={sourceName ?? t("ingestSourceUnknown")} />}
          {item.location && <p><bdi>{coordinates(locale, item.location)}</bdi></p>}
          {canReview && item.review_state === "PENDING" && <div className="flex flex-wrap gap-2">
            <Command icon={Check} {...command} label={t("gradeConfirm")} run={async () => {
              await attempt.send({ id: item.id, decision: "CONFIRMED", version: item.version },
                key => api.reviewProposal(batch.id, item.id, { decision: "CONFIRMED", version: item.version }, key));
              return t("done");
            }} />
            <Command icon={Pencil} {...command} label={t("gradeCorrect")} inputs={[
              { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
            ]} run={async values => {
              const body = { decision: "CORRECTED" as const, version: item.version, reason: value(values, "reason") };
              await attempt.send({ id: item.id, body }, key => api.reviewProposal(batch.id, item.id, body, key));
              return t("done");
            }} />
            <Command icon={CircleX} destructive {...command} label={t("gradeReject")} inputs={[
              { key: "reason", label: t("ingestFileReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
            ]} run={async values => {
              const body = { decision: "REJECTED" as const, version: item.version, reason: value(values, "reason") };
              await attempt.send({ id: item.id, body }, key => api.reviewProposal(batch.id, item.id, body, key));
              return t("done");
            }} />
          </div>}
        </article>;
      })}
    </Results>
  </section>;
}

function BatchArtifacts({ api, locale, batch, canReview, fileNames }: {
  api: Ingest; locale: Locale; batch: BatchSummary; canReview: boolean; fileNames: ReadonlyMap<string, string>;
}) {
  const { t } = locale;
  const query = api.useArtifacts(batch.id);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <>
    <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("ingestArtifacts")}>
      <h4 className="font-semibold">{t("ingestArtifacts")}</h4>
      <Results query={query} locale={locale} empty={!rows?.length}>
        {rows?.map(item => <article key={item.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere">
          <strong>{t(`artifact_${item.kind}`)}</strong>
          <p className="tabular-nums text-fg-muted">{size(locale, item.size_bytes)}</p>
          <time className="text-fg-muted tabular-nums" dateTime={item.created_at}>
            {new Date(item.created_at).toLocaleString(locale.locale)}
          </time>
          <ArtifactActions api={api} locale={locale} item={item} />
        </article>)}
      </Results>
    </section>
    <RecoveryBoundary locale={locale}>
      <BatchProposals api={api} locale={locale} batch={batch} canReview={canReview} fileNames={fileNames} />
    </RecoveryBoundary>
  </>;
}

function UploadSection({ api, locale, batch, incident, existing, activeInTray, hashFile }: {
  api: Ingest; locale: Locale; batch: BatchSummary; incident: IncidentRef;
  existing: BatchFile[]; activeInTray: boolean; hashFile: (file: File, signal: AbortSignal) => Promise<string>;
}) {
  const { t } = locale;
  const uploads = useUploads();
  const refresh = api.useChanges();
  const [selection, setSelection] = useState<Selection>();
  const [targets, setTargets] = useState<Record<string, ProductTarget>>({});
  const [filter, setFilter] = useState("");
  const [busy, wait] = useState(false);
  const [failure, fail] = useState<string>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);
  const origin = storageOrigin(import.meta.env.VITE_STORAGE_ORIGIN as unknown);
  const needsReselect = !activeInTray && batch.state === "UPLOADING" && existing.some(f => needsUploadStates.has(f.state));
  const filteredFiles = useMemo(() => {
    if (!selection) return [];
    const needle = filter.trim().toLowerCase();
    const matched = needle ? selection.files.filter(item => item.path.toLowerCase().includes(needle)) : selection.files;
    const marked = selection.files.filter(item => targets[item.path] && !matched.some(m => m.path === item.path));
    return [...marked, ...matched];
  }, [filter, selection, targets]);

  async function start() {
    if (activeInTray || !selection?.files.length || !origin || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    wait(true);
    fail(undefined);
    try {
      const hashed: { clientId: string; picked: Picked; sha256: string; productTarget: "ORTHOMOSAIC" | "MESH_3D_TILES" | null }[] = [];
      for (const picked of selection.files) {
        const digest = await hashFile(picked.file, controller.signal);
        const chosen = targets[picked.path] ?? "";
        hashed.push({
          clientId: crypto.randomUUID(), picked, sha256: digest,
          productTarget: chosen === "" ? null : chosen,
        });
      }
      // Compare against ALL pages on the server so reload recovery never re-registers files from page 2+.
      const allExisting = await api.listAllFiles(batch.id, controller.signal);
      const bySha = new Map(allExisting.map(f => [f.sha256, f]));
      const toRegister = hashed.filter(h => !bySha.has(h.sha256));
      const chunkMax = batch.max_files_per_request || 100;
      let revision = batch.revision;
      const serverFiles = new Map<string, { file: BatchFile; picked: Picked }>();
      for (const h of hashed) {
        const match = bySha.get(h.sha256);
        if (match && needsUploadStates.has(match.state)) serverFiles.set(match.id, { file: match, picked: h.picked });
      }
      for (let i = 0; i < toRegister.length; i += chunkMax) {
        const slice = toRegister.slice(i, i + chunkMax);
        const receipt = await api.addFiles(batch.id, {
          revision,
          entries: slice.map(item => ({
            client_id: item.clientId, relative_path: item.picked.path,
            size_bytes: item.picked.file.size, sha256: item.sha256,
            mime_type: item.picked.file.type || null,
            product_target: item.productTarget,
          })),
        }, crypto.randomUUID());
        revision = receipt.revision;
        controller.signal.throwIfAborted();
        for (const registered of receipt.items) {
          if (!needsUploadStates.has(registered.state)) continue;
          const match = slice.find(item => item.clientId === registered.client_id);
          if (match) serverFiles.set(registered.id, { file: registered, picked: match.picked });
        }
      }

      const work = [...serverFiles.values()];
      if (!work.length) {
        await refresh();
        setSelection(undefined);
        setTargets({});
        return;
      }
      const metaByPath = new Map(work.map(item => [item.picked.path, item.file]));
      const queue = transfers<Picked>(async (picked, signal, acknowledged) => {
        const meta = metaByPath.get(picked.path);
        if (!meta) return;
        await api.uploadFile(batch.id, meta.id, picked.file, meta.sha256, origin, signal, acknowledged);
      }, { lanes: batch.max_concurrent_files || 4 });
      queue.add(work.map(item => ({ id: item.file.id, value: item.picked, size: item.picked.file.size })));
      const unsubscribe = queue.subscribe(() => {
        const { counts } = queue.snapshot();
        if (!counts.waiting && !counts.sending) {
          if (!counts.failed) unsubscribe();
          refresh().catch((error: unknown) => { fail(describe(locale, error).message); });
        }
      });
      uploads.add({
        id: batch.id, name: batch.name, incident: { name: incident.name, code: incident.code },
        queue, cancel: async () => {
          const latest = await api.getBatch(batch.id);
          await api.cancel(batch.id, latest.generation, crypto.randomUUID());
          await refresh();
        },
      });
      setSelection(undefined);
      setTargets({});
    } catch (error) {
      if (!controller.signal.aborted) {
        fail(describe(locale, error).message);
        await refresh();
      }
    } finally {
      active.current = null;
      wait(false);
    }
  }

  return <div className="grid gap-3">
    {needsReselect && <p role="status" className="text-sm text-fg-muted">{t("ingestReselectHelp")}</p>}
    {!origin ? <p className="text-sm text-fg-muted">{t("uploadOrigin")}</p> : <>
      <Picker locale={locale} disabled={busy || activeInTray} choose={next => { setSelection(next); setTargets({}); setFilter(""); }} />
      {selection && <>
        <p className="text-sm tabular-nums">{fill(t("ingestChosen"), {
          count: selection.files.length.toLocaleString(locale.locale),
          size: size(locale, selection.files.reduce((sum, item) => sum + item.file.size, 0)),
        })}</p>
        {selection.files.length > 0 && <div className="grid gap-2">
          <label className="grid gap-1 text-sm">
            <span>{t("ingestFilterFiles")}</span>
            <input type="search" value={filter} onChange={event => { setFilter(event.target.value); }}
              className="min-block-11 rounded-lg border border-border bg-surface px-3 py-2 text-base text-fg" />
          </label>
          <p className="text-xs text-fg-muted tabular-nums">{fill(t("ingestFilterShowing"), {
            shown: Math.min(25, filteredFiles.length).toLocaleString(locale.locale),
            total: filteredFiles.length.toLocaleString(locale.locale),
          })}</p>
          <ul className="grid gap-2 text-sm">
            {filteredFiles.slice(0, 25).map(item => <li key={item.path} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-raised p-2">
              <bdi className="font-mono wrap-anywhere">{item.path}</bdi>
              <label className="flex items-center gap-2">
                <span className="text-fg-muted">{t("ingestProductTarget")}</span>
                <Select aria-label={`${t("ingestProductTarget")} ${item.path}`}
                  value={targets[item.path] ?? ""} onChange={event => {
                    const chosen = z.enum(productTargets).parse(event.target.value);
                    setTargets(prev => ({ ...prev, [item.path]: chosen }));
                  }}>
                  <option value="">{t("ingestProductNone")}</option>
                  <option value="ORTHOMOSAIC">{t("ingestProductOrthomosaic")}</option>
                  <option value="MESH_3D_TILES">{t("ingestProductMesh")}</option>
                </Select>
              </label>
            </li>)}
          </ul>
        </div>}
        <LeftOut skipped={selection.skipped} locale={locale} />
        <div className="flex flex-wrap gap-2">
          {selection.files.length > 0 && <Action icon={Upload} disabled={busy || activeInTray}
            label={t(busy ? "loading" : needsReselect ? "ingestReselect" : "ingestStartUpload")}
            onPress={() => { start().catch((error: unknown) => { fail(describe(locale, error).message); }); }} />}
          <Action icon={X} variant="secondary" disabled={busy} label={t("ingestClear")} onPress={() => { setSelection(undefined); setTargets({}); setFilter(""); }} />
        </div>
      </>}
    </>}
    {failure && <p role="alert">{failure}</p>}
  </div>;
}

function analyzeDisabledReason(row: BatchSummary, activeInTray: boolean) {
  if (activeInTray || row.state === "UPLOADING") return "ingestAnalyzeDisabledUploading" as const;
  if (row.state === "PREFLIGHT" || !row.plan_digest) return "ingestAnalyzeDisabledPreflight" as const;
  if (row.counts.verified_files === 0) return "ingestAnalyzeDisabledNoInput" as const;
  return "ingestAnalyzeDisabledPreflight" as const;
}

function BatchDetail({ api, locale, incident, id, canUpload, canAnalyze, canReview, hashFile }: {
  api: Ingest; locale: Locale; incident: IncidentRef; id: string;
  canUpload: boolean; canAnalyze: boolean; canReview: boolean;
  hashFile: (file: File, signal: AbortSignal) => Promise<string>;
}) {
  const { t } = locale;
  const activeInTray = useBatchUploading(id);
  const query = api.useBatch(id);
  const filesQuery = api.useFiles(id, false);
  const stepsQuery = api.useSteps(id);
  const [attempt] = useState(() => intent());
  const command = useCommand({ api, locale });
  const row = query.isSuccess ? query.data : undefined;
  const existingFiles = useMemo(() => filesQuery.data?.pages.flatMap(p => p.items) ?? [], [filesQuery.data]);
  const fileNames = useMemo(() => new Map(existingFiles.map(file => [file.id, file.relative_path])), [existingFiles]);
  const preflightFailed = useMemo(
    () => stepsQuery.isSuccess && stepsQuery.data.pages.some(page => page.items.some(step => step.stage === "PREFLIGHT" && step.state === "FAILED")),
    [stepsQuery.data, stepsQuery.isSuccess],
  );
  const actions = new Set(row?.allowed_actions ?? []);
  const terminal = row ? ["RUNNING", "COMPLETED", "CANCELLED", "FAILED"].includes(row.state) : false;
  const analyzeReady = Boolean(row && canAnalyze && actions.has("ANALYZE") && row.plan_digest && !activeInTray);
  return <Results query={query} locale={locale}>
    {row && <div className="grid gap-4 rounded-lg border border-border bg-field p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className="text-base"><bdi>{row.name}</bdi></strong>
        <span className="rounded-md bg-surface-raised px-3 py-1 text-sm font-medium">{t(`batch_${row.state}`)}</span>
      </div>
      <div className="grid gap-1 rounded-lg bg-surface-raised p-3 text-sm tabular-nums">
        <p className="font-semibold">{t("ingestSummary")}</p>
        <p className="text-fg-muted">{fill(t("ingestCounts"), {
          total: row.counts.total_files.toLocaleString(locale.locale),
          uploaded: row.counts.uploaded_files.toLocaleString(locale.locale),
          verified: row.counts.verified_files.toLocaleString(locale.locale),
          skipped: row.counts.skipped_files.toLocaleString(locale.locale),
        })}</p>
        {Object.keys(row.counts.by_media_kind).length > 0 && <p className="text-fg-muted">
          {Object.entries(row.counts.by_media_kind).map(([kind, count]) =>
            `${mediaKindLabel(t, kind)}: ${count.toLocaleString(locale.locale)}`).join(" · ")}
        </p>}
        {Object.keys(row.counts.by_skip_reason).length > 0 && <p className="text-severity-moderate">
          {Object.entries(row.counts.by_skip_reason).map(([reason, count]) =>
            `${skipReasonLabel(t, reason)}: ${count.toLocaleString(locale.locale)}`).join(" · ")}
        </p>}
      </div>
      {!!row.groups?.length && <section className="grid gap-2" aria-label={t("ingestGroups")}>
        <h4 className="font-semibold">{t("ingestGroups")}</h4>
        {row.groups.map((group, index) => <div key={group.group_key} className="grid gap-1 text-sm">
          <p>{groupLabel(locale, index, t(`fileKind_${group.media_kind}`), group.file_ids.length)} <bdi>{group.camera_model}</bdi></p>
          {group.needs_review_reasons.map(reason => <p key={reason} className="text-severity-moderate">{groupReason(t, reason)}</p>)}
        </div>)}
      </section>}
      {preflightFailed && <div className="grid gap-2">
        <p role="alert" className="text-sm font-medium text-severity-high">{t("ingestPreflightFailed")}</p>
        {canUpload && actions.has("PREFLIGHT") && <Command icon={RefreshCw} {...command} label={t("ingestPreflightRetry")} run={async () => {
          const latest = await api.getBatch(row.id);
          await attempt.send({ id: row.id, revision: latest.revision, op: "preflight" },
            key => api.preflight(row.id, latest.revision, key));
          return t("done");
        }} />}
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        {canUpload && actions.has("EDIT") && <Command icon={Pencil} {...command} label={t("ingestRename")} inputs={[
          { key: "name", label: t("ingestBatchName"), initial: row.name, limit: 480, schema: batchNameSchema },
        ]} run={async values => {
          const body = { name: value(values, "name"), revision: row.revision };
          await attempt.send({ id: row.id, body }, key => api.edit(row.id, body, key));
          return t("done");
        }} />}
        {canAnalyze && !terminal && (analyzeReady ? <Command icon={ScanSearch} {...command} primary label={t("ingestAnalyze")} run={async () => {
          const digest = row.plan_digest;
          if (!digest) return t("done");
          const body = { plan_digest: digest, revision: row.revision };
          await attempt.send({ id: row.id, body }, key => api.analyze(row.id, body, key));
          return t("done");
        }} /> : <>
          <Action icon={ScanSearch} disabled label={t("ingestAnalyze")} onPress={() => undefined} />
          <p role="status" className="text-sm text-fg-muted">{t(analyzeDisabledReason(row, activeInTray))}</p>
        </>)}
        {canAnalyze && actions.has("RESUME") && <Command icon={Play} {...command} label={t("ingestResumeBatch")} run={async () => {
          await attempt.send({ id: row.id, revision: row.revision, op: "resume" }, key => api.resume(row.id, row.revision, key));
          return t("done");
        }} />}
        {(canUpload || canAnalyze) && actions.has("CANCEL") && <Command icon={Ban} destructive {...command} label={t("ingestCancelBatch")} run={async () => {
          const latest = await api.getBatch(row.id);
          await attempt.send({ id: row.id, generation: latest.generation, op: "cancel" },
            key => api.cancel(row.id, latest.generation, key));
          return t("done");
        }} />}
      </div>
      {canUpload && actions.has("ADD_FILES") &&
        <UploadSection api={api} locale={locale} batch={row} incident={incident} existing={existingFiles}
          activeInTray={activeInTray} hashFile={hashFile} />}
      <RecoveryBoundary locale={locale}>
        <BatchFiles api={api} locale={locale} batch={row} canEdit={canUpload && actions.has("EDIT")} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <BatchPipeline api={api} locale={locale} batch={row} canAnalyze={canAnalyze} />
      </RecoveryBoundary>
      <RecoveryBoundary locale={locale}>
        <BatchArtifacts api={api} locale={locale} batch={row} canReview={canReview} fileNames={fileNames} />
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
    {canUpload && <Command icon={Plus} {...command} primary label={t("ingestNewBatch")} inputs={[
      { key: "name", label: t("ingestBatchName"), limit: 480, schema: batchNameSchema },
    ]} run={async values => {
      const name = value(values, "name");
      const created = await attempt.send({ name }, key => api.create(name, key));
      select(created.id);
      return t("done");
    }} />}
    <Results query={query} locale={locale} empty={!rows?.length}>
      {rows?.map(row => <article key={row.id} className="grid min-inline-0 gap-2 rounded-lg bg-surface-raised p-3">
        <Action icon={FolderOpen} expanded={selected === row.id} variant="secondary" label={row.name}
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
