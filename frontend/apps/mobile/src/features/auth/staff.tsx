import { LogIn, LogOut, RefreshCw, ShieldCheck, Trash2, UserRound, X } from "lucide-react-native";
import { useContext, useLayoutEffect, useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { AppState, FlatList, ScrollView, Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { Identity } from "./identity";
import { clearProfilePhoto } from "../profile";
import { FieldNavigation } from "./field-navigation";
import { Proof, Setup } from "./mfa";
import { AgencyScene } from "../agency-scene";
import { codeAnswer, codeProblem, usePreset, receivesOffers, needsEnrollment, onEnrollmentRequired, type Challenge, ApiError, type Profile, type StaffSession } from "@rescuevision/api";
import { Action, Bone, Field, FieldPanel, RecoveryBoundary, Skeleton } from "@rescuevision/ui/native";
import { CodePage, Passage } from "@rescuevision/ui/native-code";
import type { language } from "@rescuevision/i18n";
import { SosPanel } from "../sos/panel";
import { demoBuild, deviceQueue } from "../services";
import { DemoCrew } from "./demo";
import { StaffGhost, useSigned } from "./entry";
import { report as reportFailure } from "../status";
import { useQueue } from "../sos/queue";
import { useInboxRows } from "../inbox/list";
import { OffersPanel } from "../inbox/offers";
import { Device } from "../inbox/device";
import { useCaseRows } from "../missions/cases";
import { useMissionRows } from "../missions/mine";

import { BiometricSetting } from "./biometric";
import type { Credentials } from "../services";

interface Props {
  store?: Credentials;
  session: StaffSession;
  citizen?: () => void;
  locale: ReturnType<typeof language>;
}

const fieldNames = ["email", "password"] as const;
const validators = {
  email: z.email().max(254),
  password: z.string().min(1).max(128),
};

function AgencyBackdrop({ session, user }: { session: StaffSession; user: Profile }) {
  const update = useContext(AgencyScene);
  const preset = usePreset(session.client, { channel: "mobile", actor: user.id, agency: user.agency?.id });
  const accent = preset.isError ? undefined : preset.data?.layout.accent;
  useEffect(() => {
    update(accent === "platform" ? "drone" : accent);
    return () => { update(); };
  }, [accent, update]);
  return null;
}

function FieldList({ session, locale, user, header, saving, footer, sos }: Props & {
  header: ReactElement; footer: ReactElement; user: Profile; saving: (busy: boolean) => void; sos: boolean;
}) {
  const ref = useRef<FlatList<ReactElement>>(null);
  const props = { client: session.client, locale, user };
  const missions = useMissionRows({ ...props, saving });
  const inbox = useInboxRows(props);
  const [caseHeader, ...assigned] = useCaseRows({ ...props, saving });
  // Jump within the existing virtualized list. Keep pending work and SOS mounted in its header.
  const rows = [...(caseHeader ? [caseHeader] : []), ...assigned, ...missions,
    ...(receivesOffers(user.role_code) ? [<OffersPanel key="offers" {...props} />] : []), ...inbox];
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempts = useRef(0);
  useEffect(() => () => { clearTimeout(retry.current); }, []);
  function jump(target: "start" | "cases" | "missions" | "inbox") {
    clearTimeout(retry.current);
    attempts.current = 0;
    if (target === "start") {
      ref.current?.scrollToOffset({ offset: 0, animated: false });
      return;
    }
    const key = target === "cases" ? "case-header" : target === "missions" ? "mission-header" : "inbox-header";
    const index = rows.findIndex(row => row.key === key);
    if (index >= 0) ref.current?.scrollToIndex({ index, animated: false });
  }
  return <View className="flex-1">
    <FieldNavigation locale={locale} sos={sos} cases={!!caseHeader} jump={jump} />
    <FlatList ref={ref} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets className="flex-1" contentContainerClassName="px-4 pbe-10"
      ListHeaderComponent={header} ListFooterComponent={footer}
      data={rows} keyExtractor={row => String(row.key)} windowSize={5} initialNumToRender={(caseHeader ? 7 : 6) + (receivesOffers(user.role_code) ? 1 : 0)}
      onScrollBeginDrag={() => { clearTimeout(retry.current); }}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        ref.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        if (++attempts.current > 2) return;
        const key = rows[index]?.key;
        retry.current = setTimeout(() => {
          const current = ref.current;
          const data = current?.props.data;
          if (data && data[index]?.key === key) current.scrollToIndex({ index, animated: false });
        }, 120);
      }}
      renderItem={({ item }) => <View className="py-2"><RecoveryBoundary locale={locale}>{item}</RecoveryBoundary></View>} />
  </View>;
}

function PendingWork({ actor, locale }: Pick<Props, "locale"> & { actor: string }) {
  const query = useQuery({
    queryKey: ["localPending", actor], networkMode: "always", retry: false, gcTime: 0,
    queryFn: async () => (await deviceQueue()).pending(actor),
  });
  const { refetch } = query;
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") refetch().catch(reportFailure);
    });
    return () => { listener.remove(); };
  }, [refetch]);
  if (query.isError) return <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{locale.t("fieldStorage")}</Text>;
  if (query.isPending) return <Skeleton label={locale.t("loading")}><Bone size="md" type="font-sans text-sm" /></Skeleton>;
  const count =
    locale.t("fieldPending").replace("{count}", query.data.toLocaleString(locale.locale));
  return <Text accessibilityLiveRegion="polite" className="font-sans text-sm font-medium text-fg-muted">{count}</Text>;
}

// A fresh query cache per signed-in user: switching accounts never shows the previous user's data (M4).
function Signed({ session, locale, actor, user, logout, busy, stopRestore, account }: Props & {
  account: ReactElement;
  actor: string; user?: Profile; logout: () => void; busy: boolean; stopRestore: () => void;
}) {
  const [cache] = useState(() => new QueryClient());
  useEffect(() => () => { cache.clear(); }, [cache]);
  const [leaving, leave] = useState(false);
  const [changing, lock] = useState(false);
  const [progress, savingProgress] = useState(0);
  const reports = Boolean(user?.permissions.includes("incident.view") && user.permissions.includes("hazard.report"));
  const positions = user?.permissions.includes("position.share") ?? false;
  const enabled = user?.permissions.includes("sos.raise") ?? false;
  const queue = useQueue(session.client, actor, enabled && !busy);
  const { t } = locale;
  const [failed, fail] = useState(false);
  const header = <View className="gap-4 py-4">
    <FieldPanel tone="identity">
    {account}
    {(failed || queue.error) && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(queue.error ?? "sosStorage")}</Text>}
    {queue.warning && <>
      <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t("sosPurgeWarning")}</Text>
      <Action icon={X} label={t("cancel")} variant="secondary" onPress={() => { queue.warn(false); }} />
    </>}
    <View className={queue.warning ? "gap-3" : "flex-row items-center justify-end gap-2"}>
      {user && !busy && !leaving && !queue.warning && !queue.busy && !progress &&
        (enabled || positions || reports || user.permissions.some(permission =>
          permission === "case.update" || permission === "case.verify" || permission === "mission.update_status")) &&
        <View className="flex-1"><RecoveryBoundary locale={locale}><PendingWork actor={actor} locale={locale} /></RecoveryBoundary></View>}
      <Action icon={queue.warning ? Trash2 : LogOut} variant="secondary" label={t(queue.warning ? "sosPurge" : "logout")} disabled={busy || progress > 0 || changing || queue.busy}
        onPress={() => { stopRestore(); leave(true); queue.logout(logout).finally(() => { leave(false); }).catch(() => { fail(true); }); }} />
    </View>
    </FieldPanel>
    {user && (enabled || positions || reports) && !leaving && !queue.warning && !busy && <RecoveryBoundary locale={locale}>
      <SosPanel saving={active => { savingProgress(n => n + (active ? 1 : -1)); }} client={session.client} user={user} locale={locale} queue={queue} />
    </RecoveryBoundary>}
  </View>;
  return <QueryClientProvider client={cache}>
    {user && !leaving && <AgencyBackdrop session={session} user={user} />}
    {user && !busy && !leaving && !queue.warning ?
      <FieldList key={user.agency?.id} session={session} user={user} locale={locale} header={header} sos={enabled}
        saving={active => { savingProgress(n => n + (active ? 1 : -1)); }}
        footer={<RecoveryBoundary locale={locale}><Device session={session} locale={locale} actor={actor} lock={lock} /></RecoveryBoundary>} /> :
      <ScrollView automaticallyAdjustKeyboardInsets contentContainerClassName="px-5" keyboardShouldPersistTaps="handled">{header}</ScrollView>}
  </QueryClientProvider>;
}

export function Staff({ store, session, locale, citizen }: Props) {
  const { t } = locale;
  const signed = useSigned(store);
  const [user, show] = useState<Profile | null>();
  const [problem, report] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const [remoteFailure, warn] = useState(false);
  const generation = useRef(0);
  const [owner, remember] = useState<string>();
  const [version, reload] = useState(0);

  useEffect(() => {
    let active = true;
    const request = ++generation.current;
    session.restore().then(profile => {
      if (active && request === generation.current) { show(profile); remember(profile?.id); report(undefined); }
    }).catch((error: unknown) => {
      if (active && request === generation.current) {
        const stored = session.queueActor();
        remember(stored);
        show(previous => previous?.id === stored ? previous : undefined);
        report(error instanceof ApiError ? error : new ApiError(0));
      }
    });
    return () => { active = false; };
  }, [session, version]);

  const [challenge, setChallenge] = useState<Challenge>();
  // Why the last code did not sign the person in. It stays above the form until they try again.
  const [refused, refuse] = useState<string>();
  const [proven, arrive] = useState(false);
  const [hidden, hide] = useState(AppState.currentState === "background");
  const [setup, restrict] = useState<{ actor: string; required: boolean }>();
  const restricted = user && (needsEnrollment(user) || user.id === setup?.actor);
  useEffect(() => () => { challenge?.cancel(); }, [challenge]);
  useLayoutEffect(() => {
    if (!owner) return;
    return onEnrollmentRequired(session.client, () => { restrict({ actor: owner, required: true }); });
  }, [owner, session]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      hide(state !== "active");
      if (state === "active" && user && !busy && !restricted) reload(value => value + 1);
    });
    return () => { subscription.remove(); };
  }, [user, busy, restricted]);

  function complete(profile: Profile | null) {
    generation.current++;
    restrict(undefined);
    setChallenge(undefined);
    refuse(undefined);
    report(undefined);
    warn(false);
    remember(profile?.id);
    show(profile);
  }

  const form = useForm({
    defaultValues: { email: "", password: "" },
    onSubmit: async ({ value }) => {
      if (busy) return;
      setBusy(true);
      try {
        const result = await session.begin(value);
        form.reset();
        refuse(undefined);
        arrive(false);
        report(undefined);
        if (result.kind === "challenge") setChallenge(result);
        else complete(result.user);
      } catch (error) {
        report(error instanceof ApiError ? error : new ApiError(0));
      } finally {
        setBusy(false);
      }
    },
  });
  function logout() {
    generation.current++;
    restrict(undefined);
    setBusy(true);
    session.logout().finally(async () => {
      if (owner) await clearProfilePhoto(owner);
    }).then(() => { warn(false); }).catch(() => { warn(true); }).finally(() => {
      report(undefined);
      remember(undefined);
      show(null);
      setBusy(false);
    }).catch(() => { report(new ApiError(0)); });
  }
  if (user === undefined && !problem) return <StaffGhost locale={locale} signed={signed} />;
  const account = <View className={owner ? "gap-2 border-be border-border pbe-2" : "gap-5 p-1"}>
    {!owner && !challenge && <View className="block-1 inline-8 rounded-full bg-gold" />}
    {!owner && !challenge && <Text accessibilityRole="header" className="font-sans text-3xl font-semibold text-fg">
      {t(demoBuild ? "demoTitle" : "staffEntry")}
    </Text>}
    {problem && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(problem.key)}</Text>}
    {remoteFailure && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("staffLogoutFailed")}</Text>}
    {refused && <View className="gap-1">
      <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-critical">{refused}</Text>
      <Text className="font-sans text-base font-medium text-severity-critical">{t("mfaRestart")}</Text>
    </View>}
    {challenge ? <Proof locale={locale} hidden={hidden} cancel={() => { setChallenge(undefined); }}
      verify={async (kind, code) => {
        // One code for each sign-in: the server closes the challenge with the first answer.
        const wrong = t(kind === "TOTP" ? "codeWrong" : "codeWrongRecovery");
        const answer = await codeAnswer(async () => {
          const profile = await challenge.verify(kind, code);
          return () => { complete(profile); };
        }, { t, wrong: () => wrong + " " + t("mfaRestart"), after: (reason, known) => () => {
          refuse(known ? wrong : t(codeProblem(reason).key));
          setChallenge(undefined);
        } });
        return answer.kind === "correct" ? { ...answer, leave: () => { arrive(true); } } : answer;
      }} /> : user === null && demoBuild ? <DemoCrew locale={locale} citizen={citizen}
      enter={async opened => { complete(await session.adopt(opened)); }} /> : user === null ? <>
      {fieldNames.map(name => (
        <form.Field key={name} name={name} validators={{
          onSubmit: ({ value }) => validators[name].safeParse(value).success ? undefined : t("invalidField"),
        }}>
          {field => <Field label={t(name)} secret={name === "password"} passwordLocale={name === "password" ? locale : undefined} value={field.state.value}
            maxLength={name === "email" ? 254 : 128} onChange={field.handleChange}
            error={field.state.meta.errors.length ? t("invalidField") : undefined} />}
        </form.Field>
      ))}
      <Action icon={LogIn} label={t(busy ? "loading" : "login")} disabled={busy}
        onPress={() => { form.handleSubmit().catch(() => { report(new ApiError(0)); }); }} />
      {citizen && <Action icon={UserRound} label={t("citizenEntry")} variant="secondary" disabled={busy} onPress={citizen} />}
    </> : <>
      {user && !problem && <Identity key={user.id} session={session} user={user} locale={locale}
        editable={!busy && !restricted} hidden={hidden} complete={complete} />}
      {user && problem && <Text className="font-sans text-base font-medium text-severity-high">{t("stale")}</Text>}
      {user && restricted && !busy ? <>
        {(needsEnrollment(user) || setup?.required) &&
          <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("errors.mfa_enrollment_required")}</Text>}
        <Setup key={user.id} actor={user.id} locale={locale} session={session} finish={complete} hidden={hidden}
          cancel={!needsEnrollment(user) && !setup?.required ? () => { restrict(undefined); } : undefined} />
      </> : <>
      {user && store && !busy && !problem && <BiometricSetting store={store} locale={locale} />}
      <View className="flex-row flex-wrap items-center justify-between">
        {user && !user.mfa_enabled && <Action icon={ShieldCheck} variant="quiet" disabled={busy} label={t("mfaStart")}
          onPress={() => { restrict({ actor: user.id, required: false }); }} />}
        <View className="ms-auto"><Action icon={RefreshCw} variant="quiet" disabled={busy} label={t(problem ? "retry" : "refresh")}
          onPress={() => { reload(value => value + 1); }} /></View>
      </View>
      </>}
    </>}
  </View>;
  return owner ? <Passage key="signed" to={proven}><Signed account={account} busy={busy} logout={logout} key={owner} actor={owner}
    stopRestore={() => { generation.current++; }} session={session} locale={locale} user={restricted ? undefined : user ?? undefined} /></Passage> :
    <Passage key="entry" from={proven}><CodePage>
      <View className="my-10"><FieldPanel tone="identity">{account}</FieldPanel></View>
    </CodePage></Passage>;
}
