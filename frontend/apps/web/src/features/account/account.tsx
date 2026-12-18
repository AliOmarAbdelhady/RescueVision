import { Proof, Setup } from "./mfa";
import { needsEnrollment, onEnrollmentRequired, type Challenge } from "@rescuevision/api";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import { account, ApiError, profileKey, useProfile, type Gateway, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field } from "@rescuevision/ui";
import { checks, fields, initial, limits, submit, type Mode } from "./model";

interface Props {
  client: Gateway;
  locale: ReturnType<typeof language>;
}
type Result = Awaited<ReturnType<typeof submit>> | { user: Profile | null };
type Notice = Awaited<ReturnType<typeof submit>>["notice"] | "signoutFailed" | "unavailable";
interface FormProps extends Props {
  user: Profile | null;
  complete: (result: Result) => void;
  mode: Mode;
  select: (mode: Mode) => void;
}

function Form({ client, locale, user, complete, mode, select }: FormProps) {
  const { t } = locale;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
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
      try {
        const result = await submit(account(client), mode, value);
        if (!active.current) return;
        form.reset();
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
    <form id={user ? "profile" : undefined} data-access="" className="grid min-inline-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit().catch(() => { fail(new ApiError(0)); });
      }}>
      <h2 className="wrap-anywhere text-3xl font-semibold tracking-tight">{t(mode)}</h2>
      {fields[mode].map(name => (
        <form.Field name={name} key={name} validators={{ onSubmit: ({ value }) => checks[name].safeParse(value).success ? undefined : t("invalidField") }}>
          {field => <Field label={t(name)} maxLength={limits[name]} value={field.state.value}
            secret={name.includes("password") || name === "token"}
            passwordLocale={name.includes("password") ? locale : undefined}
            onChange={value => { fail(undefined); field.handleChange(value); }}
            error={field.state.meta.errors.length || failure?.validationFor(fields[mode]).fields.has(name)
              ? t("invalidField") : undefined} />}
        </form.Field>
      ))}
      {failure && <p role="alert">{t(failure.key)} <bdi>{failure.reference}</bdi></p>}
      {seconds > 0 && <p>{countdown}</p>}
      <Action submit onPress={() => undefined} label={t(busy ? "loading" : mode === "edit" ? "save" : mode)} disabled={disabled} />
      <div data-options="" className="grid gap-1 border-bs border-border pbs-3">
        {choices.filter(item => item !== mode).map(item =>
          <Action key={item} variant="secondary" disabled={busy} label={t(item)} onPress={() => { select(item); }} />)}
      </div>
    </form>
  );
}

export function Account({ client, locale, children }: Props & { children?: (user: Profile) => ReactNode }) {
  const { t } = locale;
  const cache = useQueryClient();
  const [mode, setMode] = useState<Mode>();
  const [notice, notify] = useState<Notice>();
  const [remoteFailure, setRemoteFailure] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [challenge, setChallenge] = useState<Challenge>();
  const [failure, fail] = useState<ApiError>();
  const [setup, restrict] = useState<{ actor: string; required: boolean }>();
  const query = useProfile(client, !remoteFailure && !leaving && !challenge && !setup && !failure);
  const actor = query.data?.id;
  useEffect(() => () => { challenge?.cancel(); }, [challenge]);
  useLayoutEffect(() => {
    if (!actor) return;
    return onEnrollmentRequired(client, () => { restrict({ actor, required: true }); });
  }, [actor, client]);
  function complete(result: Result) {
    fail(undefined);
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
  if (query.isPending || leaving) return <p data-loading="" role="status">{t("loading")}</p>;
  if (challenge) return <Proof locale={locale} cancel={() => { setRemoteFailure(true); setChallenge(undefined); }}
    verify={async (kind, code) => {
      try { complete({ user: await challenge.verify(kind, code) }); }
      catch (error) {
        setChallenge(undefined);
        fail(error instanceof ApiError ? error : new ApiError(0));
      }
    }} />;
  if (query.isError) {
    return <>
      <p role="alert">{query.data ? t("stale") : t("unavailable")}</p>
      <p>{t(query.error instanceof ApiError ? query.error.key : "errors.unknown")}</p>
      <Action label={t("retry")} onPress={() => {
        query.refetch().catch(() => { notify("unavailable"); });
      }} />
    </>;
  }
  const user = query.data;
  const updated = t("updated").replace("{time}", new Date(query.dataUpdatedAt).toLocaleString(locale.locale));
  const active = user ? (mode === "change" ? mode : "edit") : (mode === "edit" || mode === "change" ? "login" : mode ?? "login");
  return <>
    {failure && <p role="alert">{t(failure.key)} {t("mfaRestart")}</p>}
    {notice && <p role="status">{t(notice)}</p>}
    {user && <>
      <bdi className="wrap-anywhere">{user.email}</bdi>
      <p>{updated}</p>
      <Action variant="secondary" label={t("logout")} onPress={() => {
        logout().catch(() => { notify("signoutFailed"); setLeaving(false); });
      }} />
    </>}
    {user && (needsEnrollment(user) || setup?.actor === user.id) ? <>
      {(needsEnrollment(user) || setup?.required) && <p role="status">{t("errors.mfa_enrollment_required")}</p>}
      <Setup cancel={!needsEnrollment(user) && !setup?.required ? () => { restrict(undefined); } : undefined} key={user.id} actor={user.id} client={client} locale={locale} finish={next => { complete({ user: next }); }} />
    </> : <>
    {user && !user.mfa_enabled && <Action label={t("mfaStart")} onPress={() => { restrict({ actor: user.id, required: false }); }} />}
    {user && children?.(user)}
    <Form key={(user?.id ?? "") + active} client={client} locale={locale} mode={active} user={user}
      complete={complete} select={next => { setMode(next); notify(undefined); }} />
    </>}
  </>;
}
