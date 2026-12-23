import { AlertTriangle, Building2, ChevronDown, ChevronUp, CircleCheck, CirclePause, ClipboardList, Route, Save, Send, Spline, Trash2 } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import {
  hazards, hazardsForRules, intent, OutboxError, reportBody, roads, savedProblem,
  type Gateway, type Outbox, type Scope, type components,
} from "@rescuevision/api";
import { buildings } from "@rescuevision/api/src/buildings";
import { coordinates, localizedNumber, type language } from "@rescuevision/i18n";
import { FieldPanel, SectionHeading, Action, Field } from "@rescuevision/ui/native";
import { decimal, locationFields, Measure } from "../measure";
import { deviceQueue } from "../services";
import { SentenceGhost } from "../ghosts";
import { message, Status, report } from "../status";
import { Photo } from "./photo";

interface Props {
  scope: Scope; incident: string; client: Gateway; locale: ReturnType<typeof language>;
  saving: (busy: boolean) => void; canReportHazard?: boolean; canPropose?: boolean;
}
const fields = ["casePeople", "latitude", "longitude", "sosAccuracy", "fieldReportNote"] as const;
const schema = locationFields.extend({ casePeople: decimal.pipe(z.int().min(1).max(500)), fieldReportNote: z.string().trim().max(1000) });
const states = { queued: "sosQueued", sending: "sosSending", unconfirmed: "sosUnconfirmed",
  review: "sosReview", expired: "sosExpired", confirmed: "sosConfirmed" } as const;
const roadConditions = ["CLEAR", "DAMAGED", "DEBRIS", "FLOODED", "BLOCKED", "UNKNOWN"] as const;
const damageGrades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"] as const;
const severities = [1, 2, 3, 4, 5] as const;

function receiptId(raw: string) {
  try { return z.object({ case_id: z.uuid() }).parse(JSON.parse(raw)).case_id; }
  catch { return undefined; }
}

function HazardForm({ scope, client, incident, locale, saving }: Props) {
  const { t } = locale;
  const [api] = useState(() => hazards(client, scope, incident));
  const [attempt] = useState(() => intent());
  const [kind, setKind] = useState<components["schemas"]["Report"]["hazard_type"]>("FLOOD_WATER");
  const [severity, setSeverity] = useState<number>(3);
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [acc, setAcc] = useState("");
  const [depth, setDepth] = useState("");
  const [stamp, record] = useState<number>();
  const [mediaId, setMediaId] = useState<string>();
  const [photoKey, resetPhoto] = useState(0);
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [done, finish] = useState<string>();

  async function submit() {
    fail(undefined);
    finish(undefined);
    const loc = locationFields.safeParse({ latitude: lat, longitude: lon, sosAccuracy: acc });
    const water = depth.trim() === "" ? { success: true as const, data: undefined } : decimal.pipe(z.int().min(0).max(2000)).safeParse(depth);
    if (!loc.success || !water.success || (water.data !== undefined && kind !== "FLOOD_WATER")) {
      fail(t("invalidField"));
      return;
    }
    lock(true);
    saving(true);
    try {
      const body: components["schemas"]["Report"] = {
        hazard_type: kind, severity,
        geom: { type: "Point", coordinates: [loc.data.longitude, loc.data.latitude] },
        location_error_m: loc.data.sosAccuracy,
        attributes: water.data !== undefined ? { water_depth_cm: water.data } : {},
        ...(mediaId ? { media_id: mediaId } : {}),
      };
      const receipt = await attempt.send(body, key => api.report(body, key));
      finish(t("fieldReceipt").replace("{id}", receipt.hazard_id));
      setMediaId(undefined);
      resetPhoto(n => n + 1);
    } catch (cause) {
      fail(message(locale, cause));
    } finally {
      lock(false);
      saving(false);
    }
  }

  return <View className="gap-3 border-bs border-border pbs-4">
    <SectionHeading icon={AlertTriangle} label={t("hazardPoint")} />
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
    {done && <Text accessibilityLiveRegion="polite" className="font-sans text-base font-semibold text-fg">{done}</Text>}
    <View className="flex-row flex-wrap gap-2">
      {hazardsForRules.map(item => <Action key={item} pressed={kind === item} variant={kind === item ? "primary" : "secondary"}
        label={t(item)} onPress={() => { setKind(item); }} />)}
    </View>
    <View className="flex-row flex-wrap gap-2">
      {severities.map(level => <Action key={level} pressed={severity === level} variant={severity === level ? "primary" : "secondary"}
        label={`${t("severity")} ${level.toLocaleString(locale.locale)}`} onPress={() => { setSeverity(level); }} />)}
    </View>
    <Measure locale={locale} busy={busy} stamp={stamp} apply={fix => {
      setLat(String(fix.lat));
      setLon(String(fix.lon));
      setAcc(String(fix.accuracy));
      record(fix.timestamp);
    }} />
    <Field label={t("latitude")} value={lat} maxLength={24} onChange={v => { setLat(v); record(undefined); }} />
    <Field label={t("longitude")} value={lon} maxLength={24} onChange={v => { setLon(v); record(undefined); }} />
    <Field label={t("hazardAccuracy")} value={acc} maxLength={10} onChange={v => { setAcc(v); record(undefined); }} />
    {kind === "FLOOD_WATER" && <Field label={t("hazardWater")} value={depth} maxLength={4} onChange={setDepth} />}
    <Photo key={photoKey} client={client} scope={scope} incident={incident} locale={locale} purpose="HAZARD_PHOTO" attach={setMediaId} />
    {mediaId && <Text className="font-sans text-sm text-fg-muted">{t("uploadAccepted")}</Text>}
    <Action icon={CircleCheck} disabled={busy} label={t("continueAction")} onPress={() => { submit().catch(report); }} />
  </View>;
}

function RoadForm({ scope, client, incident, locale, saving }: Props) {
  const { t } = locale;
  const [api] = useState(() => roads(client, scope, incident));
  const [attempt] = useState(() => intent());
  const [segment, setSegment] = useState("");
  const [condition, setCondition] = useState<typeof roadConditions[number]>("DEBRIS");
  const [depth, setDepth] = useState("");
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [done, finish] = useState<string>();

  async function submit() {
    fail(undefined);
    finish(undefined);
    const id = decimal.pipe(z.int().positive()).safeParse(segment);
    const water = depth.trim() === "" ? { success: true as const, data: null } : decimal.pipe(z.int().min(0).max(2000)).safeParse(depth);
    if (!id.success || !water.success || (condition === "FLOODED" && water.data === null)) {
      fail(t("invalidField"));
      return;
    }
    lock(true);
    saving(true);
    try {
      const body = { condition, water_depth_cm: water.data };
      await attempt.send({ id: id.data, body }, key => api.observe(id.data, body, key));
      finish(t("roadRecorded"));
    } catch (cause) {
      fail(message(locale, cause));
    } finally {
      lock(false);
      saving(false);
    }
  }

  return <View className="gap-3 border-bs border-border pbs-4">
    <SectionHeading icon={Route} label={t("roadReport")} />
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
    {done && <Text accessibilityLiveRegion="polite" className="font-sans text-base font-semibold text-fg">{done}</Text>}
    <Field label={t("roadSegmentId")} value={segment} maxLength={16} onChange={setSegment} />
    <View className="flex-row flex-wrap gap-2">
      {roadConditions.map(item => <Action key={item} pressed={condition === item} variant={condition === item ? "primary" : "secondary"}
        label={t(item)} onPress={() => { setCondition(item); }} />)}
    </View>
    {condition === "FLOODED" && <Field label={t("roadDepth")} value={depth} maxLength={4} onChange={setDepth} />}
    <Action icon={CircleCheck} disabled={busy} label={t("continueAction")} onPress={() => { submit().catch(report); }} />
  </View>;
}

function DamageForm({ scope, client, incident, locale, saving }: Props) {
  const { t } = locale;
  const [api] = useState(() => buildings(client, scope, incident));
  const [attempt] = useState(() => intent());
  const [buildingId, setBuildingId] = useState("");
  const [grade, setGrade] = useState<typeof damageGrades[number]>("MAJOR");
  const [reason, setReason] = useState("");
  const [busy, lock] = useState(false);
  const [error, fail] = useState<string>();
  const [done, finish] = useState<string>();

  async function submit() {
    fail(undefined);
    finish(undefined);
    const id = z.uuid().safeParse(buildingId.trim());
    const note = z.string().trim().min(3).max(500).safeParse(reason);
    if (!id.success || !note.success) {
      fail(t("invalidField"));
      return;
    }
    lock(true);
    saving(true);
    try {
      const body = { damage_grade: grade, reason: note.data };
      await attempt.send({ id: id.data, body }, key => api.propose(id.data, body, key));
      finish(t("gradeProposed"));
      setReason("");
    } catch (cause) {
      fail(message(locale, cause));
    } finally {
      lock(false);
      saving(false);
    }
  }

  return <View className="gap-3 border-bs border-border pbs-4">
    <SectionHeading icon={Building2} label={t("gradePropose")} />
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
    {done && <Text accessibilityLiveRegion="polite" className="font-sans text-base font-semibold text-fg">{done}</Text>}
    <Field label={t("buildingId")} value={buildingId} maxLength={36} onChange={setBuildingId} />
    <View className="flex-row flex-wrap gap-2">
      {damageGrades.map(item => <Action key={item} pressed={grade === item} variant={grade === item ? "primary" : "secondary"}
        label={t(item)} onPress={() => { setGrade(item); }} />)}
    </View>
    <Field label={t("gradeReason")} value={reason} maxLength={500} onChange={setReason} />
    <Action icon={CircleCheck} disabled={busy} label={t("continueAction")} onPress={() => { submit().catch(report); }} />
  </View>;
}

export function FieldReports(props: Props) {
  const { canReportHazard = true, canPropose = false } = props;
  const [activeForm, setForm] = useState<"hazard" | "road" | "damage">();
  const { t } = props.locale;
  const [open, toggle] = useState(false);
  return <FieldPanel motif="reports">
    {canReportHazard && <>
      <Action icon={ClipboardList} expanded={open} variant={open ? "primary" : "secondary"} label={t("fieldReports")} onPress={() => { toggle(!open); }} />
      {open && <Reports {...props} />}
      <Action icon={AlertTriangle} expanded={activeForm === "hazard"} variant={activeForm === "hazard" ? "primary" : "secondary"}
        label={t("hazardPoint")} onPress={() => { setForm(activeForm === "hazard" ? undefined : "hazard"); }} />
      {activeForm === "hazard" && <HazardForm {...props} />}
      <Action icon={Spline} expanded={activeForm === "road"} variant={activeForm === "road" ? "primary" : "secondary"}
        label={t("roadReport")} onPress={() => { setForm(activeForm === "road" ? undefined : "road"); }} />
      {activeForm === "road" && <RoadForm {...props} />}
    </>}
    {canPropose && <>
      <Action icon={Building2} expanded={activeForm === "damage"} variant={activeForm === "damage" ? "primary" : "secondary"}
        label={t("gradePropose")} onPress={() => { setForm(activeForm === "damage" ? undefined : "damage"); }} />
      {activeForm === "damage" && <DamageForm {...props} />}
    </>}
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
  const count = body && t("caseCount").replace("{count}", localizedNumber(locale, body.people_count));
  const accuracy = body && t("caseAccuracy").replace("{distance}", localizedNumber(locale, body.location_error_m));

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
    <Status locale={locale} query={query} pending={<SentenceGhost />} />
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(error)}</Text>}
    {query.isSuccess && <>
      {!row ? <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text> : <>
        <Text className="font-sans text-sm text-fg-muted">{new Date(row.queued_at).toLocaleString(locale.locale)}</Text>
        <Text className="font-sans text-base font-semibold text-fg" accessibilityLiveRegion="polite">{t(row.state === "confirmed" && !receipt ? "fieldStorage" : states[row.state])}</Text>
        {received && <Text className="font-sans text-base text-fg">{received}</Text>}
        {body && <>
          <Text className="font-sans text-base text-fg">{count}</Text>
          <Text className="font-mono text-sm text-fg">{coordinates(locale, body.location)}</Text>
          <Text className="font-sans text-sm text-fg-muted">{accuracy}</Text>
          {body.note && <Text className="font-sans text-base text-fg">{body.note}</Text>}
        </>}
        {reason && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(reason)}</Text>}
        {pending && body && <Action icon={Send} disabled={busy} label={t("fieldSendReport")}
          onPress={() => { run((box, signal) => box.sendReport(client, actor, incident, row.id, signal)).catch(report); }} />}
        {row.state !== "sending" && <Action icon={pending ? CirclePause : Trash2} disabled={busy} variant="secondary" label={t(pending ? "fieldHold" : "fieldDeleteReport")}
          onPress={() => { run(box => pending ? box.reviewReport(actor, incident, row.id) : box.removeReport(actor, incident, row.id)).catch(report); }} />}
        {index > 0 && <Action icon={ChevronUp} disabled={busy} label={t("fieldNewer")} onPress={() => { select(rows[index - 1]?.id); }} />}
        {index + 1 < rows.length && <Action icon={ChevronDown} disabled={busy} label={t("fieldOlder")} onPress={() => { select(rows[index + 1]?.id); }} />}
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
        <Action icon={Save} disabled={busy} label={t("fieldSaveReport")} onPress={() => { form.handleSubmit().catch(report); }} />
      </View>
    </>}
  </View>;
}
