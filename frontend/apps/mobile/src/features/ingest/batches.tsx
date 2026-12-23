import { Camera, ChevronDown, CircleCheck, CloudUpload, FolderOpen, Layers, Plus, RefreshCw, Trash2, X } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { z } from "zod";
import { ingest, intent, type BatchSummary, type Gateway, type Ingest, type Scope } from "@rescuevision/api";
import { sha256 } from "@rescuevision/api/src/sha256";
import { groupLabel, groupReason, stepReason, type language } from "@rescuevision/i18n";
import { Action, Bone, Field, FieldPanel, SectionHeading, times } from "@rescuevision/ui/native";
import { ingestPhotoService } from "../services";
import { Known } from "../ghosts";
import { message, report, Status } from "../status";

interface Props {
  client: Gateway; scope: Scope; incident: string; locale: ReturnType<typeof language>;
  canUpload: boolean; saving: (busy: boolean) => void;
}

const waitingStates = new Set(["WAITING_MODEL", "WAITING_CAPABILITY", "WAITING_INPUT"]);
const needsUploadStates = new Set(["DECLARED", "UPLOADING"]);
const batchNameSchema = z.string().trim().min(1).max(480).refine(v => /[^\p{Cc}]/u.test(v));
const maxMobilePhotos = 10;

interface PickedPhoto { id: string; name: string; type: string; bytes: ArrayBuffer }

function hashBytes(bytes: ArrayBuffer) {
  const digest = sha256();
  digest.update(new Uint8Array(bytes));
  return digest.hex();
}

function formatUnsent(template: string, count: number, tag: string) {
  return template.replace("{count}", count.toLocaleString(tag));
}

function MobileUpload({ api, batch, locale, saving, onUploaded, queued, setQueued }: {
  api: Ingest; batch: BatchSummary; locale: ReturnType<typeof language>;
  queued: PickedPhoto[]; setQueued: React.Dispatch<React.SetStateAction<PickedPhoto[]>>;
  saving: (busy: boolean) => void; onUploaded: () => void;
}) {
  const { t } = locale;
  const [service] = useState(() => ingestPhotoService());
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [sentNotice, setSentNotice] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);

  if (!service) return <Text className="font-sans text-sm text-fg-muted">{t("uploadOrigin")}</Text>;

  async function pickOne() {
    if (!service || busy) return;
    fail(undefined);
    setSentNotice(false);
    if (queued.length >= maxMobilePhotos) {
      fail(t("ingestMobileLimit"));
      return;
    }
    lock(true);
    try {
      saving(true);
      const picked = await service.pick();
      if (!picked) return;
      setQueued(prev => [...prev, { id: randomUUID(), ...picked }]);
    } catch (cause) {
      fail(cause instanceof RangeError ? t("sosPhotoInvalid") : message(locale, cause));
    } finally {
      lock(false);
      saving(false);
    }
  }

  async function sendAll() {
    if (!service || !queued.length || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    lock(true);
    saving(true);
    fail(undefined);
    setSentNotice(false);
    try {
      const latest = await api.getBatch(batch.id, controller.signal);
      const existing = await api.listAllFiles(batch.id, controller.signal);
      const bySha = new Map(existing.map(f => [f.sha256, f]));
      const entries = queued.map(item => ({ item, digest: hashBytes(item.bytes) }));
      const toRegister = entries.filter(entry => !bySha.has(entry.digest));
      const matched = new Map<string, { fileId: string; state: string; item: PickedPhoto; digest: string }>();
      for (const entry of entries) {
        const found = bySha.get(entry.digest);
        if (found) matched.set(entry.item.id, { fileId: found.id, state: found.state, item: entry.item, digest: entry.digest });
      }
      if (toRegister.length > 0) {
        const receipt = await api.addFiles(batch.id, {
          revision: latest.revision,
          entries: toRegister.map(({ item, digest }) => ({
            client_id: item.id, relative_path: item.name,
            size_bytes: item.bytes.byteLength, sha256: digest, mime_type: item.type,
          })),
        }, randomUUID());
        for (const registered of receipt.items) {
          const entry = toRegister.find(e => e.item.id === registered.client_id);
          if (entry) matched.set(entry.item.id, { fileId: registered.id, state: registered.state, item: entry.item, digest: entry.digest });
        }
      }

      const remaining: PickedPhoto[] = [];
      let uploaded = 0;
      for (const { item } of entries) {
        const record = matched.get(item.id);
        if (!record) {
          remaining.push(item);
          continue;
        }
        if (record.state === "UPLOADED" || record.state === "VERIFIED") {
          uploaded += 1;
          continue;
        }
        if (!needsUploadStates.has(record.state)) {
          remaining.push(item);
          continue;
        }
        await api.uploadFile(batch.id, record.fileId, record.item.bytes, record.digest, service.origin, controller.signal, undefined, service.send, randomUUID);
        uploaded += 1;
      }
      setQueued(remaining);
      if (remaining.length === 0 && uploaded === entries.length) {
        setSentNotice(true);
        onUploaded();
      } else {
        fail(t("ingestMobilePartial"));
      }
    } catch (cause) {
      if (!controller.signal.aborted) fail(message(locale, cause));
    } finally {
      active.current = null;
      lock(false);
      saving(false);
    }
  }

  const unsentText = queued.length > 0 ? formatUnsent(t("ingestMobileUnsent"), queued.length, locale.locale) : undefined;

  return <View className="gap-2 border-bs border-border pbs-3">
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
    {sentNotice && <Text accessibilityLiveRegion="polite" className="font-sans text-base font-semibold text-fg">{t("ingestMobileSent")}</Text>}
    {unsentText && <Text accessibilityLiveRegion="polite" className="font-sans text-base font-semibold text-severity-high">{unsentText}</Text>}
    {queued.map(item => <Text key={item.id} className="font-mono text-sm text-fg-muted">{item.name}</Text>)}
    <Action icon={Camera} variant="secondary" disabled={busy} label={t("ingestMobilePick")} onPress={() => { pickOne().catch(report); }} />
    {queued.length > 0 && <>
      <Action icon={CloudUpload} disabled={busy} label={t(busy ? "loading" : "ingestMobileSend")} onPress={() => { sendAll().catch(report); }} />
      <Action icon={Trash2} variant="secondary" disabled={busy} label={t("ingestClear")} onPress={() => { setQueued([]); }} />
    </>}
  </View>;
}

function formatCounts(template: string, counts: BatchSummary["counts"], tag: string) {
  const values: Record<string, string> = {
    total: counts.total_files.toLocaleString(tag),
    uploaded: counts.uploaded_files.toLocaleString(tag),
    verified: counts.verified_files.toLocaleString(tag),
    skipped: counts.skipped_files.toLocaleString(tag),
  };
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

function Steps({ api, batch, canUpload, locale }: {
  api: Ingest; batch: BatchSummary; canUpload: boolean; locale: ReturnType<typeof language>;
}) {
  const { t } = locale;
  const query = api.useSteps(batch.id);
  const refresh = api.useChanges();
  const [attempt] = useState(() => intent(randomUUID));
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  async function retry() {
    lock(true);
    fail(undefined);
    try {
      await attempt.send({ id: batch.id, revision: batch.revision }, key => api.preflight(batch.id, batch.revision, key));
      await refresh();
    } catch (cause) {
      fail(message(locale, cause));
    } finally {
      lock(false);
    }
  }
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  const hasWaiting = batch.state === "WAITING" || Boolean(rows?.some(step => waitingStates.has(step.state)));
  return <View className="gap-2 border-bs border-border pbs-3">
    <Status tight query={query} locale={locale} pending={times(3, index => <View key={index} className="gap-1 rounded-lg bg-surface-raised p-3">
      <Bone size="lg" /><Bone size="sm" type="font-sans text-sm" />
    </View>)} />
    {!!batch.groups?.length && <Text className="font-sans text-base font-semibold text-fg">{t("ingestGroups")}</Text>}
    {batch.groups?.map((group, index) => <View key={group.group_key}>
      <Text className="font-sans text-sm text-fg">{groupLabel(locale, index, t(`fileKind_${group.media_kind}`), group.file_ids.length)}</Text>
      {group.camera_model && <Text className="font-mono text-sm text-fg-muted">{group.camera_model}</Text>}
      {group.needs_review_reasons.map(reason => <Text key={reason} className="font-sans text-sm text-severity-moderate">{groupReason(t, reason)}</Text>)}
    </View>)}
    {error && <Text accessibilityRole="alert" className="font-sans text-sm text-severity-high">{error}</Text>}
    {hasWaiting && <Text accessibilityLiveRegion="polite" className="font-sans text-sm font-semibold text-severity-moderate">
      {t("ingestWaitingNotice")}
    </Text>}
    {query.hasNextPage && <Action icon={ChevronDown} variant="quiet" disabled={query.isFetching} label={t("more")} onPress={() => { query.fetchNextPage().catch(report); }} />}
    {rows?.map(step => <View key={step.id} className="gap-1 rounded-lg bg-surface-raised p-3">
      <Text className="font-sans text-base font-semibold text-fg">{t(`stage_${step.stage}`)}</Text>
      <Text className={waitingStates.has(step.state) ? "font-sans text-sm font-semibold text-severity-moderate" : "font-sans text-sm text-fg-muted"}>
        {t(`step_${step.state}`)}
      </Text>
      {step.reason_code && <Text className="font-sans text-sm text-fg-muted">{stepReason(t, step.reason_code)}</Text>}
      {step.stage === "PREFLIGHT" && step.state === "FAILED" && <>
        <Text accessibilityRole="alert" className="font-sans text-sm text-severity-high">{t("ingestPreflightFailed")}</Text>
        {canUpload && batch.allowed_actions.includes("PREFLIGHT") && <Action icon={RefreshCw} disabled={busy} label={t("ingestPreflightRetry")}
          onPress={() => { retry().catch(report); }} />}
      </>}
      {step.blocker_codes.length > 0 && <Text className="font-sans text-sm text-severity-moderate">
        {step.blocker_codes.map(code => t(`blocker_${code}`)).join(" · ")}
      </Text>}
    </View>)}
  </View>;
}

export function IngestStatus({ client, scope, incident, locale, canUpload, saving }: Props) {
  const { t } = locale;
  const [api] = useState(() => ingest(client, scope, incident));
  const [queued, setQueued] = useState<PickedPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [open, toggle] = useState(false);
  const [selected, select] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [attempt] = useState(() => intent(randomUUID));

  const query = api.useBatches();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;

  async function createBatch() {
    fail(undefined);
    const parsed = batchNameSchema.safeParse(name);
    if (!parsed.success) {
      fail(t("invalidField"));
      return;
    }
    lock(true);
    saving(true);
    try {
      const created = await attempt.send({ name: parsed.data }, key => api.create(parsed.data, key));
      setName("");
      setCreating(false);
      select(created.id);
      await query.refetch().catch(report);
    } catch (cause) {
      fail(message(locale, cause));
    } finally {
      lock(false);
      saving(false);
    }
  }

  return <FieldPanel motif="reports">
    <Action icon={Layers} disabled={uploading} expanded={open} variant={open ? "primary" : "secondary"} label={t("ingestBatches")} onPress={() => { toggle(!open); }} />
    {open && <View className="gap-3 border-bs border-border pbs-4">
      <SectionHeading icon={Layers} label={t("ingestBatches")} />
      {canUpload && <>
        <Action disabled={busy || uploading || queued.length > 0} variant="secondary" icon={creating ? X : Plus} label={t(creating ? "cancel" : "ingestNewBatch")} onPress={() => { setCreating(!creating); fail(undefined); }} />
        {creating && <View className="gap-2">
          {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
          <Field label={t("ingestBatchName")} value={name} maxLength={480} onChange={setName} />
          <Action disabled={busy || uploading || queued.length > 0} icon={CircleCheck} label={t("continueAction")} onPress={() => { createBatch().catch(report); }} />
        </View>}
      </>}
      <Status query={query} locale={locale} pending={times(2, index => <View key={index} className="gap-2 border-bs border-border pbs-3">
        <Known icon={FolderOpen} closed bone="lg" /><Bone size="sm" type="font-sans text-sm" /><Bone size="xl" type="font-sans text-sm" />
      </View>)} />
      {queued.length > 0 && (!canUpload || !rows?.some(row => row.id === selected && row.allowed_actions.includes("ADD_FILES"))) &&
        <Action icon={Trash2} disabled={uploading} label={t("ingestClear")} onPress={() => { setQueued([]); }} />}
      {query.isSuccess && !rows?.length && <Text className="py-2 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
      {query.hasNextPage && <Action icon={ChevronDown} variant="quiet" disabled={query.isFetching} label={t("more")} onPress={() => { query.fetchNextPage().catch(report); }} />}
      {rows?.map(row => {
        const counts = formatCounts(t("ingestCounts"), row.counts, locale.locale);
        return <View key={row.id} className="gap-2 border-bs border-border pbs-3">
          <Action disabled={busy || uploading || queued.length > 0} expanded={selected === row.id} variant="secondary" icon={FolderOpen} label={row.name}
            onPress={() => { select(selected === row.id ? undefined : row.id); }} />
          <Text className="font-sans text-sm font-medium text-fg">{t(`batch_${row.state}`)}</Text>
          <Text className="font-sans text-sm text-fg-muted">{counts}</Text>
          {selected === row.id && <>
            {canUpload && row.allowed_actions.includes("ADD_FILES") &&
              <MobileUpload api={api} batch={row} locale={locale} queued={queued} setQueued={setQueued} saving={value => { saving(value); setUploading(value); }} onUploaded={() => { query.refetch().catch(report); }} />}
            <Steps api={api} batch={row} canUpload={canUpload} locale={locale} />
          </>}
        </View>;
      })}
    </View>}
  </FieldPanel>;
}
