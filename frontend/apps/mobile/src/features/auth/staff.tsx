import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppState, Text, View } from "react-native";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { ApiError, type Profile, type StaffSession } from "@rescuevision/api";
import { Action, Field, RecoveryBoundary } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { SosPanel } from "../sos/panel";
import { useQueue } from "../sos/queue";
import { MobileInbox } from "../inbox/list";
import { Device } from "../inbox/device";
import { MyMissions } from "../missions/mine";

interface Props {
  session: StaffSession;
  locale: ReturnType<typeof language>;
}

const fieldNames = ["email", "password"] as const;
const validators = {
  email: z.email().max(254),
  password: z.string().min(1).max(128),
};

// A fresh query cache per signed-in user: switching accounts never shows the previous user's data (M4).
function Signed({ session, locale, actor, user, logout, busy, stopRestore }: Props & {
  actor: string; user?: Profile; logout: () => void; busy: boolean; stopRestore: () => void;
}) {
  const [cache] = useState(() => new QueryClient());
  useEffect(() => () => { cache.clear(); }, [cache]);
  const [leaving, leave] = useState(false);
  const [changing, lock] = useState(false);
  const [progress, savingProgress] = useState(0);
  const [saving, save] = useState(false);
  const positions = user?.permissions.includes("position.share") ?? false;
  const enabled = user?.permissions.includes("sos.raise") ?? false;
  const queue = useQueue(session.client, actor, enabled && !busy);
  const { t } = locale;
  const [failed, fail] = useState(false);
  return <QueryClientProvider client={cache}>
    {(failed || queue.error) && <Text accessibilityRole="alert" className="text-fg">{t(queue.error ?? "sosStorage")}</Text>}
    {queue.warning && <>
      <Text accessibilityRole="alert" className="text-fg">{t("sosPurgeWarning")}</Text>
      <Action label={t("cancel")} variant="secondary" onPress={() => { queue.warn(false); }} />
    </>}
    <Action label={t(queue.warning ? "sosPurge" : "logout")} disabled={busy || saving || progress > 0 || changing || queue.busy}
      onPress={() => { stopRestore(); leave(true); queue.logout(logout).finally(() => { leave(false); }).catch(() => { fail(true); }); }} />
    {user && (enabled || positions) && !queue.warning && !busy && <RecoveryBoundary locale={locale}>
      <SosPanel saving={save} client={session.client} user={user} locale={locale} queue={queue} />
    </RecoveryBoundary>}
    {user && !busy && !leaving && !queue.warning && <RecoveryBoundary locale={locale}>
      <MyMissions key={user.agency?.id} saving={active => { savingProgress(n => n + (active ? 1 : -1)); }} client={session.client} user={user} locale={locale} />
    </RecoveryBoundary>}
    {user && !busy && <RecoveryBoundary locale={locale}>
      <MobileInbox key={user.agency?.id} client={session.client} user={user} locale={locale} />
    </RecoveryBoundary>}
    {user && !leaving && !queue.warning && !busy && <RecoveryBoundary locale={locale}>
      <Device session={session} locale={locale} actor={actor} lock={lock} />
    </RecoveryBoundary>}
  </QueryClientProvider>;
}

export function Staff({ session, locale }: Props) {
  const { t } = locale;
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

  useEffect(() => {
    if (!user || busy) return;
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") reload(value => value + 1);
    });
    return () => { subscription.remove(); };
  }, [user, busy]);

  const form = useForm({
    defaultValues: { email: "", password: "" },
    onSubmit: async ({ value }) => {
      if (busy) return;
      setBusy(true);
      try {
        const profile = await session.login(value);
        form.reset();
        report(undefined);
        warn(false);
        remember(profile.id);
        show(profile);
      } catch (error) {
        report(error instanceof ApiError ? error : new ApiError(0));
      } finally {
        setBusy(false);
      }
    },
  });
  function logout() {
    generation.current++;
    setBusy(true);
    session.logout().then(() => { warn(false); }).catch(() => { warn(true); }).finally(() => {
      report(undefined);
      remember(undefined);
      show(null);
      setBusy(false);
    }).catch(() => { report(new ApiError(0)); });
  }
  if (user === undefined && !problem) return <Text className="text-fg">{t("loading")}</Text>;
  return <View className="gap-4 py-6">
    {problem && <Text accessibilityRole="alert" className="text-fg">{t(problem.key)}</Text>}
    {remoteFailure && <Text accessibilityRole="alert" className="text-fg">{t("staffLogoutFailed")}</Text>}
    {user === null ? <>
      {fieldNames.map(name => (
        <form.Field key={name} name={name} validators={{
          onSubmit: ({ value }) => validators[name].safeParse(value).success ? undefined : t("invalidField"),
        }}>
          {field => <Field label={t(name)} secret={name === "password"} value={field.state.value}
            maxLength={name === "email" ? 254 : 128} onChange={field.handleChange}
            error={field.state.meta.errors.length ? t("invalidField") : undefined} />}
        </form.Field>
      ))}
      <Action label={t(busy ? "loading" : "login")} disabled={busy}
        onPress={() => { form.handleSubmit().catch(() => { report(new ApiError(0)); }); }} />
    </> : <>
      {user && !problem && <Text className="text-fg">{user.full_name}</Text>}
      {user && problem && <Text className="text-fg">{t("stale")}</Text>}
      <Action variant="secondary" disabled={busy} label={t(problem ? "retry" : "refresh")}
        onPress={() => { reload(value => value + 1); }} />
      {owner && <Signed busy={busy} logout={logout} key={owner} actor={owner} stopRestore={() => { generation.current++; }}
        session={session} locale={locale} user={user} />}
    </>}
  </View>;
}
