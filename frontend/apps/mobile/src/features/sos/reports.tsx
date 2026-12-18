import { Info } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { OutboxError, reportBody, savedProblem, type Gateway, type Outbox, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { FieldPanel, SectionHeading, Action, Field } from "@rescuevision/ui/native";
import { decimal, locationFields, Measure } from "../measure";
import { deviceQueue } from "../services";
import { Status, report } from "../status";

interface Props {
  scope: Scope; incident: string; client: Gateway; locale: ReturnType<typeof language>; saving: (busy: boolean) => void;
}
const fields = ["casePeople", "latitude", "longitude", "sosAccuracy", "fieldReportNote"] as const;
const schema = locationFields.extend({ casePeople: decimal.pipe(z.int().min(1).max(500)), fieldReportNote: z.string().trim().max(1000) });
const states = { queued: "sosQueued", sending: "sosSending", unconfirmed: "sosUnconfirmed",
  review: "sosReview", expired: "sosExpired", confirmed: "sosConfirmed" } as const;

function receiptId(raw: string) {
  try { return z.object({ case_id: z.uuid() }).parse(JSON.parse(raw)).case_id; }
  catch { return undefined; }
}

const refused = ["errors.hazard_engine_owner_required", "errors.hazard_media_owner_required",
  "errors.road_effects_owner_required", "errors.assessment_proposal_owner_required"] as const;

export function FieldReports(props: Props) {
  const [limits, explain] = useState(false);
  const { t } = props.locale;
  const [open, toggle] = useState(false);
  return <FieldPanel>
    <Action expanded={open} variant={open ? "primary" : "secondary"} label={t("fieldReports")} onPress={() => { toggle(!open); }} />
    {open && <Reports {...props} />}
    <Action variant="secondary" label={t(limits ? "back" : "otherFieldReports")} onPress={() => { explain(!limits); }} />
    {limits && <View className="gap-3 border-bs border-border pbs-4">
      <SectionHeading icon={Info} label={t("fieldReportLimits")} />
      {refused.map(key => <Text className="font-sans text-base text-fg" key={key}>{t(key)}</Text>)}
    </View>}
  </FieldPanel>;
}

function Reports({ scope, client, incident, locale, saving }: Props) {
  const { actor } = scope;
  const { t } = locale;
  const [stamp, record] = useState<number>();
  const [selected, select] = useState<string>();
  const [error, fail] = useState<"fieldStorage" | "progressFull" | "invalidField">();
  const [busy, lock] = useState(false);
  const running = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); }, []);
  const query = useQuery({ queryKey: [scope, "reports", incident], gcTime: 0, retry: false,
    queryFn: async () => (await deviceQueue()).reports(actor, incident) });
  const rows = query.data ?? [];
  const index = Math.max(0, rows.findIndex(row => row.id === selected));
  const row = rows[index];
  const body = row && reportBody(row);
  const reason = savedProblem(row?.last_error ?? null);
  const pending = row?.state === "queued" || row?.state === "unconfirmed";
  const receipt = row?.state === "confirmed" && row.receipt ? receiptId(row.receipt) : undefined;
  const received = receipt && t("fieldReceipt").replace("{id}", receipt);
  const count = body && t("caseCount").replace("{count}", String(body.people_count));
  const accuracy = body && t("caseAccuracy").replace("{distance}", String(body.location_error_m));

  async function run(work: (box: Outbox, signal: AbortSignal) => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    const abort = new AbortController();
    controller.current = abort;
    saving(true);
    lock(true);
    fail(undefined);
    try {
      const box = await deviceQueue();
      if (!abort.signal.aborted) await work(box, abort.signal);
    } catch (cause) {
      fail(cause instanceof OutboxError && cause.code === "outbox_full" ? "progressFull" : "fieldStorage");
    } finally {
      if (!abort.signal.aborted) await query.refetch().catch(report);
      running.current = false;
      saving(false);
      lock(false);
    }
  }
  const form = useForm({
    defaultValues: { casePeople: "", latitude: "", longitude: "", sosAccuracy: "", fieldReportNote: "" },
    onSubmit: async ({ value }) => {
      const parsed = schema.safeParse(value);
      if (!parsed.success) { fail("invalidField"); return; }
      const { casePeople, latitude, longitude, sosAccuracy, fieldReportNote } = parsed.data;
      await run(async box => {
        select(await box.enqueue(actor, "case.report", incident, { people_count: casePeople, location: { lat: latitude, lon: longitude },
          location_error_m: sosAccuracy, ...(fieldReportNote ? { note: fieldReportNote } : {}) }));
        form.reset();
        record(undefined);
      });
    },
  });
  return <View className="gap-3">
    <Status locale={locale} query={query} />
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(error)}</Text>}
    {query.isSuccess && <>
      {!row ? <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text> : <>
        <Text className="font-sans text-sm text-fg-muted">{new Date(row.queued_at).toLocaleString(locale.locale)}</Text>
        <Text className="font-sans text-base font-semibold text-fg" accessibilityLiveRegion="polite">{t(row.state === "confirmed" && !receipt ? "fieldStorage" : states[row.state])}</Text>
        {received && <Text className="font-sans text-base text-fg">{received}</Text>}
        {body && <>
          <Text className="font-sans text-base text-fg">{count}</Text>
          <Text className="font-mono text-sm text-fg">{body.location.lat} · {body.location.lon} · {accuracy}</Text>
          {body.note && <Text className="font-sans text-base text-fg">{body.note}</Text>}
        </>}
        {reason && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(reason)}</Text>}
        {pending && body && <Action disabled={busy} label={t("fieldSendReport")}
          onPress={() => { run((box, signal) => box.sendReport(client, actor, incident, row.id, signal)).catch(report); }} />}
        {row.state !== "sending" && <Action disabled={busy} variant="secondary" label={t(pending ? "fieldHold" : "fieldDeleteReport")}
          onPress={() => { run(box => pending ? box.reviewReport(actor, incident, row.id) : box.removeReport(actor, incident, row.id)).catch(report); }} />}
        {index > 0 && <Action disabled={busy} label={t("fieldNewer")} onPress={() => { select(rows[index - 1]?.id); }} />}
        {index + 1 < rows.length && <Action disabled={busy} label={t("fieldOlder")} onPress={() => { select(rows[index + 1]?.id); }} />}
      </>}
      <View className="gap-3 border-bs border-border pbs-4">
        <Measure locale={locale} busy={busy} stamp={stamp} apply={fix => {
          form.setFieldValue("latitude", String(fix.lat));
          form.setFieldValue("longitude", String(fix.lon));
          form.setFieldValue("sosAccuracy", String(fix.accuracy));
          record(fix.timestamp);
        }} />
        {fields.map(name => <form.Field name={name} key={name}>{field =>
          <Field label={t(name)} value={field.state.value} maxLength={name === "fieldReportNote" ? 1000 : 24}
            onChange={value => {
              field.handleChange(value);
              if (name !== "casePeople" && name !== "fieldReportNote") record(undefined);
            }} />}
        </form.Field>)}
        <Action disabled={busy} label={t("fieldSaveReport")} onPress={() => { form.handleSubmit().catch(report); }} />
      </View>
    </>}
  </View>;
}
