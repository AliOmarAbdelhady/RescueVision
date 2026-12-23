import { History, Languages, LifeBuoy, LogOut, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react-native";
import { Help } from "../citizen/help";
import { RequestHistory } from "../citizen/history";
import { AgencyScene } from "../agency-scene";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { ApiError, codeAnswer, codeTries, demoSession, type citizenStore, type CitizenProfile, type CitizenSession } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Action, FieldPanel, PhoneProof } from "@rescuevision/ui/native";
import { CodeEntry, CodePage, Passage } from "@rescuevision/ui/native-code";

type Verify = Awaited<ReturnType<CitizenSession["request"]>>;
import { BiometricSetting } from "./biometric";
import { CitizenGhost, useSigned } from "./entry";
import { apiRoot, demoBuild, type Credentials } from "../services";

// Set only in the demo build, where nobody receives a text message.
const root = demoBuild ? apiRoot : null;

interface Props { store?: Credentials; onLocaleChange?: (locale: ReturnType<typeof language>) => void; local?: Pick<ReturnType<typeof citizenStore>, "pending" | "proof" | "discard">; session: CitizenSession; locale: ReturnType<typeof language>; leave: () => void }

export function Citizen({ store, session, locale, leave, local, onLocaleChange }: Props) {
  const signed = useSigned(store);
  const [history, browse] = useState<"help" | "requests">();
  const scene = useContext(AgencyScene);
  useEffect(() => {
    scene(history === "help" ? "ems" : history === "requests" ? "drone" : "marine");
    return () => { scene(); };
  }, [history, scene]);
  const [tag, choose] = useState(locale.locale);
  const selected = useMemo(() => language(tag), [tag]);
  useEffect(() => { onLocaleChange?.(selected); }, [onLocaleChange, selected]);
  const { t } = selected;
  const next = tag === "ar" ? "en" : "ar";
  const [profile, show] = useState<CitizenProfile | null>();
  const [verify, proof] = useState<Verify>();
  const [phone, keep] = useState("");
  const wrong = useRef(0);
  const [proven, arrive] = useState(false);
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

  if (profile === undefined && busy && !problem) return <CitizenGhost locale={selected} signed={signed} />;
  if (history === "help" && profile && !warning) {
    const paused = hidden || busy;
    return <View className={hidden ? "hidden" : "flex-1"} pointerEvents={paused ? "none" : "auto"}
      accessibilityElementsHidden={paused} importantForAccessibility={paused ? "no-hide-descendants" : "auto"}>
      {/* The form stays in view, at rest, while the session is checked again. */}
      <Help key={local?.proof()} session={session} locale={selected} paused={paused} close={() => { browse(undefined); }} />
    </View>;
  }
  if (hidden && !verify) return null;
  // While a code is checked the session can already be open: that is not a request somebody left behind.
  const abandoned = profile === null && !verify ? local?.proof() : undefined;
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
  function back(reason?: unknown) {
    lock.current = false;
    proof(undefined);
    report(reason === undefined ? undefined : reason instanceof ApiError ? reason : new ApiError(0));
    if (session.expiresAt()) show(undefined);
  }
  // One message takes five wrong codes. After the last one, and after a block, only a new message helps.
  async function prove(check: Verify, code: string) {
    // A session that opens now is read by this check, not by the return from the background.
    lock.current = true;
    report(undefined);
    const answer = await codeAnswer(async () => {
      const person = await check(code);
      return () => {
        lock.current = false;
        proof(undefined);
        show(person);
        choose(person.preferred_language);
        warn(false);
      };
    }, {
      t, wrong: () => ++wrong.current < codeTries ? t("codeWrong") + " " + t("codeAgainSms") : t("codeSpent"),
      after: (reason, refused) => {
        if (refused) return wrong.current < codeTries ? undefined : () => { back(); };
        // The code was right and the session is open; only the profile is missing.
        if (session.expiresAt() || reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) return () => { back(reason); };
      },
    });
    if (answer.kind === "correct") return { ...answer, leave: () => { arrive(true); } };
    lock.current = false;
    return answer;
  }
  // Ends the session on this side too, so an answer that is still on the way cannot sign anybody in.
  function cancel() {
    back();
    session.logout().catch(fail);
  }
  return <View className={hidden ? "hidden" : "flex-1"}><Passage key={String(Boolean(profile))} from={proven && !profile} to={proven && Boolean(profile)}>
  <CodePage>
    <View className="my-10"><FieldPanel tone="identity"><View className="gap-4 p-1">
      <View className="block-1 inline-8 rounded-full bg-gold" />
      <Text accessibilityRole="header" className="font-sans text-3xl font-semibold text-fg">{t(profile ? "citizenProfile" : "citizenEntry")}</Text>
      {busy && !profile && <Text className="font-sans text-sm text-fg-muted">{t("loading")}</Text>}
      {problem && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(logoutFailed ? "citizenLogoutFailure" : problem.key)}</Text>}
      {discard ? <>
        <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t("helpPurgeWarning")}</Text>
        <Action icon={Trash2} label={t("helpPurge")} disabled={busy} onPress={signOut} />
        {abandoned ? <Action icon={ShieldCheck} variant="secondary" disabled={busy} label={t("staffEntry")} onPress={leave} /> :
          <Action icon={X} variant="secondary" disabled={busy} label={t("cancel")} onPress={() => { confirm(undefined); }} />}
      </> : profile === null && root ? <>
        <Text className="font-sans text-base text-fg-muted">{t("demoCitizenHint")}</Text>
        <Action icon={LifeBuoy} disabled={busy} label={t("demoCitizenStart")} onPress={() => {
          // A new citizen starts in Arabic on the server: keep the language on the screen.
          void run(async () => {
            await session.adopt(await demoSession(root, "citizen", "MOBILE"));
            return session.preference(tag);
          });
        }} />
        <Action icon={Languages} disabled={busy} variant="secondary" label={t("language")} onPress={() => { choose(next); }} />
        <Action icon={ShieldCheck} disabled={busy} variant="secondary" label={t("demoTitle")} onPress={leave} />
      </> : profile === null ? <>
        {verify ? <CodeEntry label={t("citizenCode")} locale={selected} hidden={hidden} check={code => prove(verify, code)}>
          {code => <Action icon={X} label={t("cancel")} disabled={code.phase === "correct"} variant="secondary" onPress={code.leaving ? code.skip : cancel} />}
        </CodeEntry> : <>
          <PhoneProof locale={selected} busy={busy} fail={fail} value={phone}
            invalid={Boolean(problem?.validationFor(["phone"]).fields.size)}
            submit={text => { keep(text); wrong.current = 0; return run(() => session.request(text, tag)); }} />
          <Action icon={Languages} disabled={busy} variant="secondary" label={t("language")} onPress={() => { choose(next); }} />
          <Action icon={ShieldCheck} disabled={busy} variant="secondary" label={t("staffEntry")} onPress={leave} />
        </>}
      </> : (profile !== undefined || !busy) && <>
        {/* A refresh keeps the page still: the buttons rest and nothing moves. */}
        {profile && <>
          <Text className="font-sans text-base text-fg">{t(profile.phone_verified_at ? "citizenVerified" : "citizenUnverified")}</Text>
          {store && <BiometricSetting store={store} paused={busy} locale={selected} />}
          <Action icon={LifeBuoy} disabled={busy} label={t("helpStart")} onPress={() => { browse("help"); }} />
          <Action icon={History} disabled={busy} variant="secondary" label={t("citizenRequests")} onPress={() => { browse("requests"); }} />
        </>}
        {!logoutFailed && !profile && <Text className="font-sans text-base font-medium text-severity-high">{t("stale")}</Text>}
        <View className="flex-row flex-wrap items-center justify-between">
          {profile && <Action icon={Languages} disabled={busy} variant="quiet" label={t("language")} onPress={() => { void run(() => session.preference(next)); }} />}
          {!logoutFailed && <Action icon={RefreshCw} disabled={busy} variant="quiet" label={t(profile ? "refresh" : "retry")} onPress={() => { void run(() => session.restore()); }} />}
          <Action icon={LogOut} disabled={busy} label={t("logout")} variant="secondary" onPress={signOut} />
        </View>
      </>}
    </View></FieldPanel></View>
  </CodePage></Passage></View>;
}
