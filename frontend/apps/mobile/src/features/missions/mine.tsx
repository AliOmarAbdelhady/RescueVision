import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { z } from "zod";
import { ApiError, intent, mine, missions, useScopeChanges, type Gateway, type Mine, type Profile, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
type Mission = Awaited<ReturnType<ReturnType<typeof missions>["create"]>>;
interface Props { client: Gateway; user: Profile; locale: Locale }
interface Query { isPending: boolean; isFetching: boolean; error: Error | null; dataUpdatedAt: number; refetch: () => Promise<unknown> }

const denials: readonly number[] = [401, 403, 404];
const reason = z.union([z.literal(""), z.string().trim().min(1).max(300)]);
// Refetch failures already surface through query.error; keep only the catalogued key for diagnostics.
const report = (error: unknown) => { console.error(error instanceof ApiError ? error.key : "errors.unknown"); };
const message = (locale: Locale, error: unknown) => locale.t(error instanceof ApiError ? error.key : "errors.unknown");

function Status({ locale, query }: { locale: Locale; query: Query }) {
  const { t } = locale;
  if (query.isPending && !query.error) return <Text className="text-fg">{t("loading")}</Text>;
  const denied = query.error instanceof ApiError && denials.includes(query.error.status);
  const stamp = t("updated").replace("{time}", new Date(query.dataUpdatedAt).toLocaleString(locale.locale));
  return <View className="gap-2">
    {query.dataUpdatedAt > 0 && !denied && <Text className="text-fg-muted">{stamp}</Text>}
    {query.error && <Text accessibilityRole="alert" className="text-fg">
      {query.dataUpdatedAt > 0 && !denied ? t("stale") + " " : ""}{message(locale, query.error)}
    </Text>}
    <Action variant="secondary" disabled={query.isFetching} label={t(query.error ? "retry" : "refresh")}
      onPress={() => { query.refetch().catch(report); }} />
  </View>;
}

// Acceptance or decline is its own decision, separate from mission progress (02-screens w6/m1).
function Answer({ api, scope, locale, mission, assignment }: { api: Mine; scope: Scope; locale: Locale; mission: Mission; assignment: string }) {
  const { t } = locale;
  const [attempt] = useState(() => intent());
  const after = useScopeChanges(scope);
  const [choice, choose] = useState<"ACCEPTED" | "DECLINED">();
  const [note, write] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, show] = useState("");
  function send(response: "ACCEPTED" | "DECLINED") {
    const parsed = reason.safeParse(note);
    if (!parsed.success) { show(t("invalidField")); return; }
    const body = { response, note: response === "DECLINED" && parsed.data ? parsed.data.trim() : null };
    setBusy(true);
    show("");
    attempt.send(body, key => api.respond(mission.incident_id, mission.id, assignment, body, key))
      .then(async () => { choose(undefined); show(t("done")); await after(); })
      .catch((error: unknown) => { show(message(locale, error)); })
      .finally(() => { setBusy(false); });
  }
  if (!choice) return <View className="gap-2">
    {result !== "" && <Text accessibilityRole="alert" className="text-fg">{result}</Text>}
    <Action label={t("acceptAssignment")} onPress={() => { choose("ACCEPTED"); }} />
    <Action variant="secondary" label={t("declineAssignment")} onPress={() => { choose("DECLINED"); }} />
  </View>;
  return <View className="gap-2">
    <Text accessibilityRole="header" className="text-fg">{t(choice === "ACCEPTED" ? "acceptAssignment" : "declineAssignment")}</Text>
    {choice === "DECLINED" && <Field label={t("declineNote")} value={note} maxLength={300} onChange={write} />}
    {result !== "" && <Text accessibilityRole="alert" className="text-fg">{result}</Text>}
    <Action disabled={busy} label={t(busy ? "loading" : "continueAction")} onPress={() => { send(choice); }} />
    <Action variant="secondary" disabled={busy} label={t("cancel")} onPress={() => { choose(undefined); show(""); }} />
  </View>;
}

function Assigned({ client, user, locale, api, scope, mission }: Props & { api: Mine; scope: Scope; mission: Mission }) {
  const { t } = locale;
  const [detail] = useState(() => missions(client, scope, mission.incident_id));
  const query = detail.useMission(mission.id);
  const pending = query.data?.assignments.filter(row => row.response === "PENDING" && row.released_at === null &&
    (row.user_id === user.id || row.team_id !== null)) ?? [];
  return <View className="gap-2">
    <Status locale={locale} query={query} />
    {query.data && !pending.length && <Text className="text-fg">{t("noPendingAssignment")}</Text>}
    {pending.map(row => <Answer key={row.id} api={api} scope={scope} locale={locale} mission={mission} assignment={row.id} />)}
  </View>;
}

export function MyMissions(props: Props) {
  const { client, user, locale } = props;
  const { t } = locale;
  const [scope] = useState<Scope>(() => ({ channel: "mobile", actor: user.id, agency: user.agency?.id }));
  const [api] = useState(() => mine(client, scope));
  const [selected, select] = useState<string>();
  const query = api.useMine();
  const { refetch } = query;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refetch().catch(report);
    });
    return () => { subscription.remove(); };
  }, [refetch]);
  const rows = query.data?.pages.flatMap(page => page.items);
  return <View className="gap-3">
    <Text accessibilityRole="header" className="text-2xl text-fg">{t("myMissions")}</Text>
    <Status locale={locale} query={query} />
    {query.isSuccess && !rows?.length && <Text className="text-fg">{t("noRecords")}</Text>}
    {rows?.map(row => <View key={row.id} className="gap-2 rounded-lg bg-surface-raised p-3">
      <Action variant="secondary" label={row.title} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
      <Text className="text-fg-muted">{t(row.mission_type)} · {t(row.status)}</Text>
      {selected === row.id && <Assigned {...props} api={api} scope={scope} mission={row} />}
    </View>)}
    {query.hasNextPage && !query.error && <Action label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>;
}
