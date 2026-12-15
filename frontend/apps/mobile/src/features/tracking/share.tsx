import { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { savedProblem, type Command, type Gateway } from "@rescuevision/api";
import { Action } from "@rescuevision/ui/native";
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

export function SharePosition({ client, actor, incident, locale, saving }: Props) {
  const { t } = locale;
  const [fix, show] = useState<Fix>();
  const [now, tick] = useState(Date.now);
  const [saved, update] = useState<Command>();
  const [busy, lock] = useState(true);
  const [issue, report] = useState<"positionDenied" | "positionStorage" | "positionStale" | "positionSession">();
  const current = useRef<AbortController | undefined>(undefined);
  const pending = saved !== undefined && ["queued", "unconfirmed", "sending"].includes(saved.state);
  const age = fix ? now - fix.timestamp : 0;

  useEffect(() => {
    const controller = new AbortController();
    current.current = controller;
    deviceQueue().then(box => box.list(actor)).then(rows => {
      if (!controller.signal.aborted) {
        update(rows.find(row => row.operation === "positions.submit" && row.incident === incident));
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
        tick(Date.now());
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
      if (!pending) {
        if (!fix || fix.timestamp > Date.now() || Date.now() - fix.timestamp > maxAge) {
          report("positionStale");
          return;
        }
        saving(true);
        try {
          await box.enqueue(actor, "positions.submit", incident, { positions: [{
            geom: { lat: fix.lat, lon: fix.lon }, accuracy_m: fix.accuracy, recorded_at: new Date(fix.timestamp).toISOString(),
          }] });
        } finally { saving(false); }
        show(undefined);
      }
      const result = await box.sharePosition(client, actor, incident, signal);
      if (result === "paused" && !controller.signal.aborted) report("positionSession");
      const rows = await box.list(actor);
      update(rows.find(row => row.operation === "positions.submit" && row.incident === incident));
    } catch {
      if (!signal.aborted) report(capture ? "positionDenied" : "positionStorage");
    } finally {
      if (current.current === controller) lock(false);
    }
  }

  const measure = fix && t("positionMeasure")
    .replace("{seconds}", Math.max(0, Math.floor(age / 1000)).toLocaleString(locale.locale))
    .replace("{accuracy}", Number(fix.accuracy).toLocaleString(locale.locale));
  const failure = savedProblem(saved?.last_error ?? null);
  return <View className="gap-2">
    <Text accessibilityRole="header" className="text-fg">{t("positionOnce")}</Text>
    {busy && <Text className="text-fg">{t("loading")}</Text>}
    {issue && <Text accessibilityRole="alert" className="text-fg">{t(issue)}</Text>}
    {measure && <Text className="text-fg">{measure}</Text>}
    {saved && <Text className="text-fg">
      {new Date(saved.queued_at).toLocaleString(locale.locale)} · {t(pending ? "positionPending" :
        saved.state === "confirmed" ? "positionAccepted" : "positionReview")}
    </Text>}
    {failure && <Text accessibilityRole="alert" className="text-fg">{t(failure)}</Text>}
    {!pending && <Action label={t("positionMeasureNow")} disabled={busy} variant="secondary"
      onPress={() => { run(true).catch(() => { report("positionDenied"); }); }} />}
    {(pending || fix !== undefined) && <Action label={t(pending ? "positionRetry" : "positionSend")} disabled={busy}
      onPress={() => { run(false).catch(() => { report("positionStorage"); }); }} />}
  </View>;
}
