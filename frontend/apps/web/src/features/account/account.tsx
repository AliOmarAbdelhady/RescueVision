import { CircleUserRound, KeyRound, LogIn, LogOut, MailCheck, Save, ShieldCheck, UserRound, UserRoundPlus } from "lucide-react";
import { roleLabel } from "../common";
import { codeAnswer, codeProblem, needsEnrollment, onEnrollmentRequired, type Challenge } from "@rescuevision/api";
import type { ReactNode } from "react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { account, ApiError, profileKey, useProfile, type Gateway, type Profile } from "@rescuevision/api";
import { moment, type language } from "@rescuevision/i18n";
import { Skeleton, Bearing, Action, Field, phoneDigits } from "@rescuevision/ui";
import { checks, fields, initial, limits, submit, type Mode } from "./model";

import { Avatar, storePortrait } from "./avatar";
import { noteSigned, wasSigned } from "../signed";
import { ProfileWait, ProofWait } from "./wait";
import { through } from "../aperture";

// Most sign-ins need this step, and it is fetched while the password is being checked. The first page stays light.
const second = () => import("./mfa");
const Proof = lazy(async () => ({ default: (await second()).Proof }));
const Setup = lazy(async () => ({ default: (await second()).Setup }));
const ProfileHeader = lazy(() => import("./profile"));
const icons = { login: LogIn, edit: UserRound, request: KeyRound, confirm: MailCheck, accept: UserRoundPlus, change: KeyRound };

interface Props {
  citizen?: () => void;
  client: Gateway;
  locale: ReturnType<typeof language>;
}
type Result = Awaited<ReturnType<typeof submit>> | { user: Profile | null };
type Notice = Awaited<ReturnType<typeof submit>>["notice"] | "signoutFailed" | "unavailable";
interface FormProps extends Props {
  notice?: Notice;
  returned?: boolean;
  enroll?: () => void;
  user: Profile | null;
  complete: (result: Result) => void;
  mode: Mode;
  select: (mode: Mode) => void;
}

function Form({ citizen, enroll, notice, returned, client, locale, user, complete, mode, select }: FormProps) {
  const { t } = locale;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  // Somebody who comes back from a refused code types again at once, and hears where they are.
  const start = useRef<HTMLFormElement>(null);
  useEffect(() => { if (returned) start.current?.querySelector("input")?.focus({ preventScroll: true }); }, [returned]);
  const [failure, fail] = useState<ApiError>();
  const [seconds, count] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!seconds) return;
    const timer = window.setTimeout(() => { count(seconds - 1); }, 1000);
    return () => { window.clearTimeout(timer); };
  }, [seconds]);
  const form = useForm({
    defaultValues: initial(user),
    onSubmit: async ({ value }) => {
      if (busy || seconds) return;
      setBusy(true);
      fail(undefined);
      if (mode === "login") second().catch((error: unknown) => { console.warn(error); });
      try {
        const result = await submit(account(client), mode, value);
        if (!active.current) return;
        if (mode === "edit" && result.user) form.reset(initial(result.user));
        else form.reset();
        complete(result);
      } catch (error) {
        if (!active.current) return;
        const problem = error instanceof ApiError ? error : new ApiError(0);
        fail(problem);
        count(Math.ceil((problem.retryAfterMs ?? 0) / 1000));
        if (problem.status === 401 && user) complete({ user: null });
      } finally {
        setBusy(false);
      }
    },
  });
  const countdown = t("retryIn").replace("{seconds}", seconds.toLocaleString(locale.locale));
  const disabled = busy || seconds > 0;
  const choices: Mode[] = user ? ["edit", "change"] : ["login", "accept", "request", "confirm"];
  return (
    <form ref={start} data-access={user ? undefined : ""} className="grid min-inline-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit().catch(() => { fail(new ApiError(0)); });
      }}>
      {user && <>
        <Bearing />
        <Suspense fallback={<Skeleton label={t("loading")}><ProfileWait user={user} locale={locale} /></Skeleton>}>
          <ProfileHeader user={user} locale={locale} disabled={disabled} />
        </Suspense>
      </>}
      <h2 className="wrap-anywhere text-3xl font-semibold tracking-tight">{t(mode)}</h2>
      {mode === "change" && <p className="text-sm text-fg-muted">{t("profilePasswordHint")}</p>}
      {fields[mode].map(name => (
        <form.Field name={name} key={name} validators={{ onSubmit: ({ value }) => checks[name].safeParse(value).success ? undefined : t("invalidField") }}>
          {field => <Field label={t(name)} maxLength={limits[name]} value={field.state.value}
            inputMode={name === "phone" ? "tel" : undefined} readOnly={busy}
            secret={name.includes("password") || name === "token"}
            passwordLocale={name.includes("password") ? locale : undefined}
            onChange={value => { fail(undefined); field.handleChange(name === "phone" ? phoneDigits(value) : value); }}
            error={field.state.meta.errors.length || failure?.validationFor(fields[mode]).fields.has(name)
              ? t("invalidField") : undefined} />}
        </form.Field>
      ))}
      {failure && <p role="alert">{t(failure.key)} <bdi>{failure.reference}</bdi></p>}
      {seconds > 0 && <p>{countdown}</p>}
      {user && notice && !failure && <p role="status">{t(notice)}</p>}
      <Action icon={mode === "edit" ? Save : icons[mode]} submit onPress={() => undefined} label={t(busy ? "loading" : mode === "edit" ? "save" : mode)} disabled={disabled} />
      {mode === "login" && citizen && <Action icon={CircleUserRound} variant="secondary" label={t("citizenEntry")} disabled={busy} onPress={citizen} />}
      <div aria-label={user ? t("profileSecurity") : undefined} role={user ? "group" : undefined} data-options="" className="grid gap-1 border-bs border-border pbs-3">
        {user && <h3 className="me-auto text-base font-semibold">{t("profileSecurity")}</h3>}
        {enroll && <Action icon={ShieldCheck} variant="secondary" disabled={busy} label={t("mfaStart")} onPress={enroll} />}
        {choices.filter(item => item !== mode).map(item =>
          <Action icon={icons[item]} key={item} variant="secondary" disabled={busy} label={t(item)} onPress={() => { select(item); }} />)}
      </div>
    </form>
  );
}

export function Account({ prepare, entry, waiting, citizen, client, locale, children }: Props & { prepare?: () => void; entry?: ReactNode; waiting?: ReactNode; children?: (user: Profile, identity: ReactNode) => ReactNode }) {
  const { t } = locale;
  const cache = useQueryClient();
  const [mode, setMode] = useState<Mode>();
  // The profile target may mount after the browser has resolved the initial fragment.
  const [profileOpen, setProfileOpen] = useState(() => window.location.hash === "#profile");
  useEffect(() => {
    function navigate() {
      const open = window.location.hash === "#profile";
      setProfileOpen(open);
      if (!open) setMode(current => current === "change" ? undefined : current);
    }
    window.addEventListener("hashchange", navigate);
    return () => { window.removeEventListener("hashchange", navigate); };
  }, []);
  const [signed] = useState(wasSigned);
  const [notice, notify] = useState<Notice>();
  const [remoteFailure, setRemoteFailure] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [challenge, setChallenge] = useState<Challenge>();
  // Why the last code did not sign the person in. It stays above the form until they try again.
  const [refused, refuse] = useState<string>();
  const [setup, restrict] = useState<{ actor: string; required: boolean }>();
  const query = useProfile(client, !remoteFailure && !leaving && !challenge && !setup && !refused);
  const actor = query.data?.id;
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (query.isPending) return;
    if (previous.current && previous.current !== actor) {
      try { storePortrait(previous.current); }
      catch { console.warn("profilePhotoFailed"); }
    }
    previous.current = actor;
    noteSigned(Boolean(actor));
  }, [actor, query.isPending]);
  useEffect(() => () => { challenge?.cancel(); }, [challenge]);
  useLayoutEffect(() => {
    if (!actor) return;
    return onEnrollmentRequired(client, () => { restrict({ actor, required: true }); });
  }, [actor, client]);
  // The next page is fetched while the code is being typed.
  useEffect(() => { if (challenge) prepare?.(); }, [challenge, prepare]);
  function complete(result: Result) {
    refuse(undefined);
    restrict(undefined);
    setChallenge("challenge" in result ? result.challenge : undefined);
    cache.removeQueries({ predicate: entry => entry.queryKey[0] !== profileKey[0] || entry.queryKey[1] !== profileKey[1] });
    cache.setQueryData(profileKey, result.user);
    if (result.user) setRemoteFailure(false);
    setMode(undefined);
    notify("notice" in result ? result.notice : undefined);
  }
  async function logout() {
    setLeaving(true);
    try {
      await cache.cancelQueries();
      await account(client).logout();
      complete({ user: null });
    } catch {
      complete({ user: null });
      setRemoteFailure(true);
      notify("signoutFailed");
    } finally {
      setLeaving(false);
    }
  }
  if (leaving || query.isPending && !query.isFetching) return <p role="status">{t("loading")}</p>;
  // Nobody was signed in here before, so the form is the likely answer and it can be used at once.
  if (query.isPending && signed && waiting) return waiting;
  if (challenge) return <Suspense fallback={<ProofWait locale={locale} />}>
    <Proof locale={locale} cancel={() => { setRemoteFailure(true); setChallenge(undefined); }}
      verify={async (kind, code) => {
        // One code for each sign-in: the server closes the challenge with the first answer.
        const wrong = t(kind === "TOTP" ? "codeWrong" : "codeWrongRecovery");
        return codeAnswer(async () => {
          const user = await challenge.verify(kind, code);
          return () => { through(() => { complete({ user }); }); };
        }, { t, wrong: () => wrong + " " + t("mfaRestart"), after: (reason, known) => () => {
          refuse(known ? wrong : t(codeProblem(reason).key));
          setChallenge(undefined);
        } });
      }} />
  </Suspense>;
  if (query.isError) {
    return <>
      <p role="alert">{query.data ? t("stale") : t("unavailable")}</p>
      <p>{t(query.error instanceof ApiError ? query.error.key : "errors.unknown")}</p>
      <Action label={t("retry")} onPress={() => {
        query.refetch().catch(() => { notify("unavailable"); });
      }} />
    </>;
  }
  const user = query.data ?? null;
  const updated = t("updated").replace("{time}", moment(locale, query.dataUpdatedAt));
  const identity = user && <div data-identity="" className="flex min-inline-0 flex-wrap items-center gap-x-4 gap-y-2">
      <Bearing />
      <Avatar user={user} />
      <div className="me-auto grid min-inline-0 gap-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-accent">
          <ShieldCheck aria-hidden className="block-4 inline-4 shrink-0 text-gold" />{roleLabel(t, user.role_code)}
        </span>
        <bdi className="wrap-anywhere text-xl font-semibold tracking-tight">{user.full_name}</bdi>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-fg-muted">
          {user.agency && <bdi className="wrap-anywhere font-medium">{user.agency.name}</bdi>}
          {(needsEnrollment(user) || setup?.actor === user.id) && <bdi className="wrap-anywhere">{user.email}</bdi>}
        </div>
      </div>
      <p className="text-sm text-fg-muted tabular-nums">{updated}</p>
      <Action icon={LogOut} variant="secondary" label={t("logout")} onPress={() => {
        logout().catch(() => { notify("signoutFailed"); setLeaving(false); });
      }} />
    </div>;
  const active = user ? (mode === "change" ? mode : "edit") : (mode === "edit" || mode === "change" ? "login" : mode ?? "login");
  const form = <Form notice={notice} returned={Boolean(refused)} citizen={citizen} enroll={user && !user.mfa_enabled ? () => { restrict({ actor: user.id, required: false }); } : undefined}
      key={(user?.id ?? "") + active} client={client} locale={locale} mode={active} user={user}
      complete={complete} select={next => { setMode(next); notify(undefined); }} />;
  return <>
    {/* Already read out on the boxes, so it is only shown here. */}
    {refused && !user && <p data-refused="" className="grid gap-1 font-medium text-severity-critical"><span>{refused}</span><span>{t("mfaRestart")}</span></p>}
    {notice && !user && <p role="status">{t(notice)}</p>}
    {(!children || (user && (needsEnrollment(user) || setup?.actor === user.id))) && identity}
    {user && (needsEnrollment(user) || setup?.actor === user.id) ? <>
      {(needsEnrollment(user) || setup?.required) && <p role="status">{t("errors.mfa_enrollment_required")}</p>}
      <Suspense fallback={<ProofWait setup locale={locale} />}><Setup cancel={!needsEnrollment(user) && !setup?.required ? () => { restrict(undefined); } : undefined} key={user.id} actor={user.id} client={client} locale={locale} finish={next => { complete({ user: next }); }} /></Suspense>
    </> : <>
    {user && children?.(user, identity)}
    {user ? <section id="profile" data-open={profileOpen || undefined} tabIndex={-1} aria-label={t("edit")}>{form}</section> : entry ?? form}
    </>}
  </>;
}
