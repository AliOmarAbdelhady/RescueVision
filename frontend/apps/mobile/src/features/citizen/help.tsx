import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Photo } from "../sos/photo";
import { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { ApiError, savedProblem, type CitizenSession, type Command, type components, type Outbox } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field, RecoveryBoundary } from "@rescuevision/ui/native";
import { decimal, locationFields, Measure } from "../measure";
import { deviceQueue } from "../services";

type Locale = ReturnType<typeof language>;
type Body = components["schemas"]["Help"];
type Work = (box: Outbox, signal: AbortSignal) => Promise<unknown>;
const kinds = ["TRAPPED", "INJURED", "MEDICAL", "FIRE", "HAZARD", "MISSING_PERSON", "OTHER"] as const;
const fields = ["latitude", "longitude", "sosAccuracy", "helpCount", "helpNotes"] as const;
const schema = locationFields.extend({
  helpCount: z.union([z.literal(""), decimal.pipe(z.int().min(1).max(500))]),
  helpNotes: z.string().trim().max(1000),
});

function HelpForm({ locale, submit, busy, api }: {
  api: ReturnType<CitizenSession["requests"]>; locale: Locale; submit: (body: Body) => Promise<void>; busy: boolean }) {
  const { t } = locale;
  const [cache] = useState(() => new QueryClient());
  useEffect(() => () => { cache.clear(); }, [cache]);
  const [media, setMedia] = useState<string>();
  const [version, reset] = useState(0);
  function attach(id?: string) {
    setMedia(id);
    reset(value => value + 1);
  }
  const [kind, select] = useState<Body["request_type"]>();
  const [stamp, record] = useState<number>();
  const [invalid, warn] = useState(false);
  const form = useForm({
    defaultValues: { latitude: "", longitude: "", sosAccuracy: "", helpCount: "", helpNotes: "" },
    onSubmit: async ({ value }) => {
      const parsed = schema.safeParse(value);
      if (!kind || !parsed.success) { warn(true); return; }
      const { latitude: lat, longitude: lon, sosAccuracy, helpCount, helpNotes } = parsed.data;
      await submit({ request_type: kind, location: { lat, lon }, location_accuracy_m: sosAccuracy,
        people_count: helpCount || null, description: helpNotes || null, ...(media && { media_ids: [media] }) });
    },
  });
  return <>
    <Text className="font-sans text-lg font-semibold text-fg">{t("helpKind")}</Text>
    {kinds.map(name => <Action key={name} label={t(name)} disabled={busy} variant={name === kind ? "primary" : "secondary"}
      onPress={() => { select(name); warn(false); }} />)}
    {kind && <Text className="font-sans text-base font-semibold text-accent" accessibilityLiveRegion="polite">{t(kind)}</Text>}
    <Measure locale={locale} busy={busy} stamp={stamp} apply={fix => {
      form.setFieldValue("latitude", String(fix.lat));
      form.setFieldValue("longitude", String(fix.lon));
      form.setFieldValue("sosAccuracy", String(fix.accuracy));
      record(fix.timestamp);
    }} />
    {fields.map(name => <form.Field name={name} key={name}>
      {field => <Field label={t(name)} value={field.state.value} readOnly={busy}
        maxLength={name === "helpNotes" ? 1000 : name === "helpCount" ? 3 : 24}
        error={invalid && !schema.shape[name].safeParse(field.state.value).success ? t("invalidField") : undefined}
        onChange={value => {
          field.handleChange(value);
          warn(false);
          if (name !== "helpNotes" && name !== "helpCount") record(undefined);
        }} />}
    </form.Field>)}
    {invalid && !kind && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("invalidField")}</Text>}
    {media ? <>
      <Text className="font-sans text-base text-fg">{t("helpPhotoIncluded")}</Text>
      <Action variant="secondary" disabled={busy} label={t("sosPhotoRemove")} onPress={() => { attach(); }} />
    </> : <QueryClientProvider client={cache}>
      <RecoveryBoundary locale={locale}>
        <Photo key={version} requests={api} paused={busy} attach={attach} locale={locale} />
      </RecoveryBoundary>
    </QueryClientProvider>}
    <Action label={t("helpSend")} disabled={busy} onPress={() => { form.handleSubmit().catch(() => { warn(true); }); }} />
  </>;
}

export function Help({ session, locale, close, paused = false }: { paused?: boolean; session: CitizenSession; locale: Locale; close: () => void }) {
  const { t } = locale;
  const [api] = useState(() => session.requests());
  const [row, show] = useState<Command | null>();
  const [failure, report] = useState<string>();
  const [working, lock] = useState(true);
  const busy = working || paused;
  const [discard, confirm] = useState(false);
  const running = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    let active = true;
    deviceQueue().then(box => api.saved(box)).then(saved => { if (active) show(saved ?? null); })
      .catch(() => { if (active) report(t("helpUnsaved")); }).finally(() => { if (active) lock(false); });
    return () => { active = false; running.current?.abort(); };
  }, [api, t]);
  async function run(work?: Work) {
    if (paused || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    lock(true);
    report(undefined);
    confirm(false);
    try {
      const box = await deviceQueue();
      controller.signal.throwIfAborted();
      await work?.(box, controller.signal);
      const saved = await api.saved(box);
      show(saved ?? null);
    } catch (error) {
      show(undefined);
      report(t(error instanceof ApiError ? error.key : "helpUnsaved"));
    } finally { running.current = undefined; lock(false); }
  }
  const reason = savedProblem(row?.last_error ?? null);
  const review = row?.state === "review" || row?.state === "expired";
  return <ScrollView automaticallyAdjustKeyboardInsets className="px-5" keyboardShouldPersistTaps="handled">
    <View className="gap-3 py-4">
      <Action label={t("citizenBack")} variant="secondary" disabled={busy} onPress={close} />
      <Text className="font-sans text-2xl font-semibold text-fg" accessibilityRole="header">{t("helpStart")}</Text>
      {busy && <Text className="font-sans text-sm text-fg-muted">{t("loading")}</Text>}
      {failure && <>
        <Text className="font-sans text-base font-medium text-severity-high" accessibilityRole="alert">{failure}</Text>
        <Action label={t("retry")} onPress={() => { void run(); }} />
      </>}
      {row === null && <HelpForm api={api} locale={locale} busy={busy} submit={body => run((box, signal) => api.submit(box, body, signal))} />}
      {row && <>
        <Text className="font-sans text-sm text-fg-muted">{new Date(row.queued_at).toLocaleString(locale.locale)}</Text>
        <Text className="font-sans text-base font-semibold text-fg" accessibilityLiveRegion="polite">{t(row.state === "confirmed" ? "helpReceipt" :
          review ? "helpReview" : row.state === "queued" && !row.attempts ? "helpQueued" : "helpUnknown")}</Text>
        {reason && <Text className="font-sans text-base font-medium text-severity-high" accessibilityRole="alert">{t(reason)}</Text>}
        {row.state === "confirmed" ?
          <Action label={t("helpAgain")} disabled={busy} onPress={() => { show(null); }} /> :
          (row.state === "queued" || row.state === "unconfirmed" || row.last_error === "retry_limit" || row.last_error === "clock_rollback") &&
          <Action label={t("helpRetry")} disabled={busy}
            onPress={() => { void run((box, signal) => api.resend(box, row.id, signal)); }} />}
        {review && <Action label={t(discard ? "continueAction" : "helpDiscard")} disabled={busy} variant="secondary"
          onPress={() => { if (discard) void run(box => api.discard(box, row.id)); else confirm(true); }} />}
      </>}
    </View>
  </ScrollView>;
}
