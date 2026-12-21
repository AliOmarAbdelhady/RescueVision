import { ChevronDown, CircleCheck, LocateFixed, Navigation, RefreshCw, Trash2, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { savedProblem, type Command, type Gateway } from "@rescuevision/api";
import { FieldPanel, SectionHeading, Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { deviceQueue, foregroundFix, mayShare } from "../services";

interface Props {
  client: Gateway;
  actor: string;
  incident: string;
  locale: ReturnType<typeof language>;
  saving: (busy: boolean) => void;
}

type Fix = NonNullable<Awaited<ReturnType<typeof foregroundFix>>>;
const maxAge = 300_000;
function fresh(fix: Fix, at = Date.now()) {
  return fix.timestamp <= at && at - fix.timestamp <= maxAge;
}

export function SharePosition({ client, actor, incident, locale, saving }: Props) {
  const { t } = locale;
  const [fix, show] = useState<Fix>();
  const [now, tick] = useState(Date.now);
  const [rows, update] = useState<Command[]>([]);
  const [reviewCount, expand] = useState(5);
  const [deleting, confirm] = useState<string>();
  const positions = rows.filter(row => row.operation === "positions.submit" && row.incident === incident);
  const reviews = positions.filter(row => row.state === "review" || row.state === "expired");
  const waiting = positions.find(row => ["queued", "unconfirmed", "sending"].includes(row.state));
  const saved = waiting ?? positions.find(row => row.state === "confirmed");
  const [busy, lock] = useState(true);
  const [issue, report] = useState<"positionDenied" | "positionStorage" | "positionStale" | "positionSession">();
  const current = useRef<AbortController | undefined>(undefined);
  const pending = waiting !== undefined;
  const age = fix ? now - fix.timestamp : 0;

  useEffect(() => {
    const controller = new AbortController();
    current.current = controller;
    deviceQueue().then(box => box.list(actor)).then(rows => {
      if (!controller.signal.aborted) {
        update(rows);
        lock(false);
      }
    }).catch(() => { if (!controller.signal.aborted) report("positionStorage"); });
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") {
        current.current?.abort();
        show(undefined);
        lock(false);
      }
    });
    return () => { current.current?.abort(); subscription.remove(); };
  }, [actor, incident]);

  useEffect(() => {
    if (!fix) return;
    const timer = setInterval(() => { tick(Date.now()); }, 1000);
    return () => { clearInterval(timer); };
  }, [fix]);

  async function run(capture: boolean) {
    if (busy || AppState.currentState !== "active") return;
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    report(undefined);
    lock(true);
    try {
      if (capture) {
        const reading = await foregroundFix();
        if (signal.aborted) return;
        if (!reading?.accuracy || reading.accuracy < 0.01 || reading.accuracy > 10000) {
          report("positionDenied");
          return;
        }
        if (!fresh(reading)) { report("positionStale"); return; }
        show(reading);
        return;
      }
      const box = await deviceQueue();
      if (!await mayShare()) {
        show(undefined);
        report("positionDenied");
        return;
      }
      if (signal.aborted) return;
      let id: string;
      if (waiting) id = waiting.id;
      else {
        if (!fix || !fresh(fix)) {
          report("positionStale");
          return;
        }
        saving(true);
        try {
          id = await box.enqueue(actor, "positions.submit", incident, { positions: [{
            geom: { lat: fix.lat, lon: fix.lon }, accuracy_m: fix.accuracy, recorded_at: new Date(fix.timestamp).toISOString(),
          }] });
        } finally { saving(false); }
        show(undefined);
      }
      const result = await box.sharePosition(client, actor, incident, id, signal);
      if (result === "paused" && !controller.signal.aborted) report("positionSession");
      const rows = await box.list(actor);
      update(rows);
    } catch {
      if (!signal.aborted) report(capture ? "positionDenied" : "positionStorage");
    } finally {
      if (current.current === controller) lock(false);
    }
  }

  async function remove(id: string) {
    lock(true);
    try {
      const box = await deviceQueue();
      await box.removePosition(actor, incident, id);
      update(await box.list(actor));
      confirm(undefined);
    } finally { lock(false); }
  }

  const measure = fix && t("positionMeasure")
    .replace("{seconds}", Math.max(0, Math.floor(age / 1000)).toLocaleString(locale.locale))
    .replace("{accuracy}", Number(fix.accuracy).toLocaleString(locale.locale));
  const failure = savedProblem(saved?.last_error ?? null);
  return <FieldPanel motif="routes">
    <SectionHeading icon={LocateFixed} label={t("positionOnce")} />
    {busy && <Text className="font-sans text-sm text-fg-muted">{t("loading")}</Text>}
    {issue && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(issue)}</Text>}
    {measure && <Text className="rounded-xl bg-field p-3 font-sans text-base font-semibold text-fg">{measure}</Text>}
    {saved && <View className="gap-1 border-s-2 border-accent ps-3">
      <Text accessibilityLiveRegion="polite" className="font-sans text-base font-semibold text-fg">{t(pending ? "positionPending" :
        saved.state === "confirmed" ? "positionAccepted" : "positionReview")}</Text>
      <Text className="font-sans text-sm text-fg-muted">{new Date(saved.queued_at).toLocaleString(locale.locale)}</Text>
    </View>}
    {failure && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(failure)}</Text>}
    {reviews.slice(0, reviewCount).map(row => <View key={row.id} className="gap-3 border-bs border-border pbs-4">
      <Text className="font-sans text-sm text-fg-muted">{new Date(row.queued_at).toLocaleString(locale.locale)} · {t("positionReview")}</Text>
      <Text className="font-sans text-base text-fg">{t(savedProblem(row.last_error) ?? "errors.unknown")}</Text>
      {deleting === row.id ? <>
        <Action icon={CircleCheck} label={t("continueAction")} disabled={busy} onPress={() => {
          remove(row.id).catch(() => { report("positionStorage"); });
        }} />
        <Action icon={X} label={t("cancel")} variant="secondary" onPress={() => { confirm(undefined); }} />
      </> : <Action icon={Trash2} label={t("sosDismiss")} variant="secondary" disabled={busy} onPress={() => { confirm(row.id); }} />}
    </View>)}
    {reviews.length > reviewCount && <Action icon={ChevronDown} variant="quiet" label={t("more")} onPress={() => { expand(value => value + 5); }} />}
    {!pending && <Action icon={LocateFixed} label={t("positionMeasureNow")} disabled={busy} variant="secondary"
      onPress={() => { run(true).catch(() => { report("positionDenied"); }); }} />}
    {(pending || fix !== undefined) && <Action icon={pending ? RefreshCw : Navigation} label={t(pending ? "positionRetry" : "positionSend")} disabled={busy}
      onPress={() => { run(false).catch(() => { report("positionStorage"); }); }} />}
  </FieldPanel>;
}
