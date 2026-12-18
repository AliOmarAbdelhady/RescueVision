import { Help } from "../citizen/help";
import { RequestHistory } from "../citizen/history";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, ScrollView, Text, View } from "react-native";
import { ApiError, type citizenStore, type CitizenProfile, type CitizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Action, FieldPanel, PhoneProof } from "@rescuevision/ui/native";

type Verify = Awaited<ReturnType<CitizenSession["request"]>>;
import { BiometricSetting } from "./biometric";
import type { Credentials } from "../services";

interface Props { store?: Credentials; onLocaleChange?: (locale: ReturnType<typeof language>) => void; local?: Pick<ReturnType<typeof citizenStore>, "pending" | "proof" | "discard">; session: CitizenSession; locale: ReturnType<typeof language>; leave: () => void }

export function Citizen({ store, session, locale, leave, local, onLocaleChange }: Props) {
  const [history, browse] = useState<"help" | "requests">();
  const [tag, choose] = useState(locale.locale);
  const selected = useMemo(() => language(tag), [tag]);
  useEffect(() => { onLocaleChange?.(selected); }, [onLocaleChange, selected]);
  const { t } = selected;
  const next = tag === "ar" ? "en" : "ar";
  const [profile, show] = useState<CitizenProfile | null>();
  const [verify, proof] = useState<Verify>();
  const [problem, report] = useState<ApiError>();
  const [busy, loading] = useState(true);
  const [hidden, hide] = useState(AppState.currentState === "background");
  const [warning, confirm] = useState<string>();
  const [logoutFailed, warn] = useState(false);
  const mounted = useRef(false);
  const lock = useRef(false);

  const run = useCallback(async (operation: () => Promise<CitizenProfile | Verify | null>, logout = false) => {
    if (lock.current) return;
    lock.current = true;

    loading(true);
    report(undefined);
    try {
      const result = await operation();
      if (!mounted.current) return;
      if (typeof result === "function") proof(() => result);
      else {
        proof(undefined);
        show(result);
        if (result) choose(result.preferred_language);
        warn(false);
      }
    } catch (error) {
      if (!mounted.current) return;
      const issue = error instanceof ApiError ? error : new ApiError(0);
      report(issue);
      browse(undefined);
      if (logout) { show(undefined); warn(true); }
      else if (session.expiresAt()) { proof(undefined); show(undefined); }
      else if (issue.code !== "invalid_token" && (issue.status === 401 || issue.status === 403)) {
        proof(undefined);
        show(null);
      }
    } finally {
      if (mounted.current) { lock.current = false; loading(false); }
    }
  }, [session]);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    lock.current = true;
    session.restore().then(result => {
      if (!active) return;
      show(result);
      if (result) choose(result.preferred_language);
    }).catch((error: unknown) => {
      if (active) report(error instanceof ApiError ? error : new ApiError(0));
    }).finally(() => {
      if (active) { lock.current = false; loading(false); }
    });
    const listener = AppState.addEventListener("change", state => {
      hide(state !== "active");
      if (state === "active" && session.expiresAt() && !lock.current) {
        void run(() => session.profile());
      }
    });
    return () => { mounted.current = false; active = false; listener.remove(); };
  }, [session, run]);

  useEffect(() => {
    const until = session.expiresAt();
    if (!profile || !until || busy) return;
    const timer = setTimeout(() => {
      show(undefined);
      void run(() => session.profile());
    }, Math.min(2147483647, Math.max(0, Date.parse(until) - Date.now())));
    return () => { clearTimeout(timer); };
  }, [profile, session, run, busy]);

  if (history === "help" && profile && !warning) {
    const paused = hidden || busy;
    return <>
      {busy && !hidden && <Text className="font-sans text-sm text-fg-muted">{t("loading")}</Text>}
      <View className={paused ? "hidden" : "flex-1"} pointerEvents={paused ? "none" : "auto"}
        accessibilityElementsHidden={paused} importantForAccessibility={paused ? "no-hide-descendants" : "auto"}>
        <Help key={local?.proof()} session={session} locale={selected} paused={paused} close={() => { browse(undefined); }} />
      </View>
    </>;
  }
  if (hidden) return null;
  const abandoned = profile === null ? local?.proof() : undefined;
  const discard = warning ?? abandoned;
  function signOut() {
    void run(async () => {
      const id = local?.proof();
      if (local && id && !discard && await local.pending()) {
        confirm(id);
        return profile ?? null;
      }
      if (discard && id !== discard) throw new ApiError(0);
      await session.logout();
      if (local && discard && local.proof() === discard) await local.discard(discard);
      confirm(undefined);
      return null;
    }, true);
  }
  if (history && profile && !busy && !discard) {
    return <RequestHistory session={session} locale={selected} close={() => { browse(undefined); }} />;
  }
  const fail = () => { report(new ApiError(0)); };
  return <ScrollView automaticallyAdjustKeyboardInsets className="px-5" keyboardShouldPersistTaps="handled">
    <View className="my-10"><FieldPanel tone={profile ? "identity" : "standard"}>
      <Text accessibilityRole="header" className="font-sans text-3xl font-semibold text-fg">{t(profile ? "citizenProfile" : "citizenEntry")}</Text>
      {busy && <Text className="font-sans text-sm text-fg-muted">{t("loading")}</Text>}
      {problem && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(logoutFailed ? "citizenLogoutFailure" : problem.key)}</Text>}
      {discard ? <>
        <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t("helpPurgeWarning")}</Text>
        <Action label={t("helpPurge")} disabled={busy} onPress={signOut} />
        {abandoned ? <Action variant="secondary" disabled={busy} label={t("staffEntry")} onPress={leave} /> :
          <Action variant="secondary" disabled={busy} label={t("cancel")} onPress={() => { confirm(undefined); }} />}
      </> : profile === null ? <>
        <PhoneProof key={String(Boolean(verify))} locale={selected} sent={Boolean(verify)} busy={busy} fail={fail}
          invalid={Boolean(problem?.validationFor(["phone", "code"]).fields.size)}
          submit={text => run(() => verify ? verify(text) : session.request(text, tag))} />
        {verify ? <Action label={t("cancel")} disabled={busy} variant="secondary" onPress={() => {
          proof(undefined); report(undefined);
        }} /> : <>
          <Action disabled={busy} variant="secondary" label={t("language")} onPress={() => { choose(next); }} />
          <Action disabled={busy} variant="secondary" label={t("staffEntry")} onPress={leave} />
        </>}
      </> : !busy && <>
        {profile && <>
          <Text className="font-sans text-base text-fg">{t(profile.phone_verified_at ? "citizenVerified" : "citizenUnverified")}</Text>
          {store && <BiometricSetting store={store} locale={selected} />}
          <Action label={t("helpStart")} onPress={() => { browse("help"); }} />
          <Action label={t("citizenRequests")} onPress={() => { browse("requests"); }} />
          <Action variant="secondary" label={t("language")} onPress={() => { void run(() => session.preference(next)); }} />
        </>}
        {!logoutFailed && <>
          {!profile && <Text className="font-sans text-base font-medium text-severity-high">{t("stale")}</Text>}
          <Action variant="secondary" label={t(profile ? "refresh" : "retry")} onPress={() => { void run(() => session.restore()); }} />
        </>}
        <Action label={t("logout")} variant="secondary" onPress={signOut} />
      </>}
    </FieldPanel></View>
  </ScrollView>;
}
