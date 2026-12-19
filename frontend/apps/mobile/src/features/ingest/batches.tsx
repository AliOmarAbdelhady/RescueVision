import { Layers } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { z } from "zod";
import { ingest, intent, type BatchSummary, type Gateway, type Ingest, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field, FieldPanel, SectionHeading } from "@rescuevision/ui/native";
import { message, report, Status } from "../status";

interface Props {
  client: Gateway; scope: Scope; incident: string; locale: ReturnType<typeof language>;
  canUpload: boolean; saving: (busy: boolean) => void;
}

const waitingStates = new Set(["WAITING_MODEL", "WAITING_CAPABILITY", "WAITING_INPUT"]);
const batchNameSchema = z.string().trim().min(1).max(480).refine(v => /[^\p{Cc}]/u.test(v));

function formatCounts(template: string, counts: BatchSummary["counts"], tag: string) {
  const values: Record<string, string> = {
    total: counts.total_files.toLocaleString(tag),
    uploaded: counts.uploaded_files.toLocaleString(tag),
    verified: counts.verified_files.toLocaleString(tag),
    skipped: counts.skipped_files.toLocaleString(tag),
  };
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

function Steps({ api, batchId, batchState, locale }: {
  api: Ingest; batchId: string; batchState: string; locale: ReturnType<typeof language>;
}) {
  const { t } = locale;
  const query = api.useSteps(batchId);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  const hasWaiting = batchState === "WAITING" || Boolean(rows?.some(step => waitingStates.has(step.state)));
  return <View className="gap-2 border-bs border-border pbs-3">
    <Status query={query} locale={locale} />
    {hasWaiting && <Text accessibilityLiveRegion="polite" className="font-sans text-sm font-semibold text-severity-moderate">
      {t("ingestWaitingNotice")}
    </Text>}
    {rows?.map(step => <View key={step.id} className="gap-1 rounded-lg bg-surface-raised p-3">
      <Text className="font-sans text-base font-semibold text-fg">{t(`stage_${step.stage}`)}</Text>
      <Text className={waitingStates.has(step.state) ? "font-sans text-sm font-semibold text-severity-moderate" : "font-sans text-sm text-fg-muted"}>
        {t(`step_${step.state}`)}
      </Text>
      {step.blocker_codes.length > 0 && <Text className="font-sans text-sm text-severity-moderate">
        {step.blocker_codes.map(code => t(`blocker_${code}`)).join(" · ")}
      </Text>}
    </View>)}
  </View>;
}

export function IngestStatus({ client, scope, incident, locale, canUpload, saving }: Props) {
  const { t } = locale;
  const [api] = useState(() => ingest(client, scope, incident));
  const [open, toggle] = useState(false);
  const [selected, select] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [attempt] = useState(() => intent());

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

  return <FieldPanel>
    <Action expanded={open} variant={open ? "primary" : "secondary"} label={t("ingestBatches")} onPress={() => { toggle(!open); }} />
    {open && <View className="gap-3 border-bs border-border pbs-4">
      <SectionHeading icon={Layers} label={t("ingestBatches")} />
      {canUpload && <>
        <Action variant="secondary" label={t(creating ? "cancel" : "ingestNewBatch")} onPress={() => { setCreating(!creating); fail(undefined); }} />
        {creating && <View className="gap-2">
          {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
          <Field label={t("ingestBatchName")} value={name} maxLength={480} onChange={setName} />
          <Action disabled={busy} label={t("continueAction")} onPress={() => { createBatch().catch(report); }} />
        </View>}
      </>}
      <Status query={query} locale={locale} />
      {query.isSuccess && !rows?.length && <Text className="py-2 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
      {rows?.map(row => {
        const counts = formatCounts(t("ingestCounts"), row.counts, locale.locale);
        return <View key={row.id} className="gap-2 border-bs border-border pbs-3">
          <Action expanded={selected === row.id} variant="secondary" label={row.name}
            onPress={() => { select(selected === row.id ? undefined : row.id); }} />
          <Text className="font-sans text-sm font-medium text-fg">{t(`batch_${row.state}`)}</Text>
          <Text className="font-sans text-sm text-fg-muted">{counts}</Text>
          {selected === row.id && <Steps api={api} batchId={row.id} batchState={row.state} locale={locale} />}
        </View>;
      })}
    </View>}
  </FieldPanel>;
}
