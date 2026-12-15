import { Progress } from "./progress";
import { AssignedRoute } from "./route";
import { message, report, Status } from "../status";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { z } from "zod";
import { intent, mine, missions, teams, useScopeChanges, type Gateway, type Mine, type Profile, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
type Mission = Awaited<ReturnType<ReturnType<typeof missions>["create"]>>;
interface Props { saving?: (busy: boolean) => void; client: Gateway; user: Profile; locale: Locale }
const reason = z.union([z.literal(""), z.string().trim().min(1).max(300)]);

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

function TeamResponse({ client, user, locale, api, scope, mission, assignment, team }: Props & {
  api: Mine; scope: Scope; mission: Mission; assignment: string; team: string;
}) {
  const { t } = locale;
  const members = teams(client, user).useMembers(team);
  const own = members.data?.pages.flatMap(page => page.items).find(row =>
    row.team_id === team && row.user_id === user.id && row.left_at === null);
  const fresh = members.isSuccess && members.isFetchedAfterMount && !members.isFetching;
  return <View className="gap-2">
    <Status locale={locale} query={members} />
    {fresh && (own?.is_leader ? <Answer api={api} scope={scope} locale={locale} mission={mission} assignment={assignment} /> :
      !own && members.hasNextPage ? <Action label={t("more")} onPress={() => { members.fetchNextPage().catch(report); }} /> :
        <Text className="text-fg">{t("onlyLeaderAnswers")}</Text>)}
  </View>;
}

function Assigned({ saving, client, user, locale, api, scope, mission, refreshing }: Props & { refreshing: boolean; api: Mine; scope: Scope; mission: Mission }) {
  const { t } = locale;
  const [selectedTeam, selectTeam] = useState<string>();
  const label = (team: string) => t("checkTeamLeader").replace("{team}", team);
  const [detail] = useState(() => missions(client, scope, mission.incident_id));
  const query = detail.useMission(mission.id);
  const found = query.isSuccess && query.data.incident_id === mission.incident_id ? query.data : undefined;
  const pending = found?.assignments.filter(row => found.status === "ASSIGNED" && row.response === "PENDING" && row.released_at === null &&
    (row.user_id === user.id || row.team_id !== null)) ?? [];
  return <View className="gap-2">
    <Status locale={locale} query={query} />
    {found && !query.hasNextPage && !pending.length && <Text className="text-fg">{t("noPendingAssignment")}</Text>}
    {found && user.permissions.includes("incident.view") &&
      <AssignedRoute client={client} scope={scope} locale={locale} incident={mission.incident_id} mission={mission.id}
        current={!refreshing && !query.isFetching && ["PLANNED", "ASSIGNED", "IN_PROGRESS"].includes(found.status)
          ? found.active_route_id : null} />}
    {found && user.permissions.includes("incident.view") && user.permissions.includes("mission.update_status") &&
      <Progress client={client} scope={scope} locale={locale} mission={found.id} incident={mission.incident_id}
        status={found.status} refreshing={refreshing || query.isFetching} saving={saving} />}
    {found && query.hasNextPage && <Action label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
    {user.permissions.includes("mission.update_status") && pending.map(row => row.team_id ?
      <View key={row.id} className="gap-2">
        <Action variant="secondary" label={label(row.team_id)}
          onPress={() => { selectTeam(selectedTeam === row.id ? undefined : row.id); }} />
        {selectedTeam === row.id && !refreshing && !query.isFetching &&
          <TeamResponse api={api} scope={scope} client={client} user={user} locale={locale} mission={mission}
            assignment={row.id} team={row.team_id} />}
      </View> : <Answer key={row.id} api={api} scope={scope} locale={locale} mission={mission} assignment={row.id} />)}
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
      else select(undefined);
    });
    return () => { subscription.remove(); };
  }, [refetch]);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <View className="gap-3">
    <Text accessibilityRole="header" className="text-2xl text-fg">{t("myMissions")}</Text>
    <Status locale={locale} query={query} />
    {query.isSuccess && !rows?.length && <Text className="text-fg">{t("noRecords")}</Text>}
    {rows?.map(row => <View key={row.id} className="gap-2 rounded-lg bg-surface-raised p-3">
      <Action variant="secondary" label={row.title} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
      <Text className="text-fg-muted">{t(row.mission_type)} · {t(row.status)}</Text>
      {selected === row.id && <Assigned {...props} refreshing={query.isFetching} api={api} scope={scope} mission={row} />}
    </View>)}
    {query.hasNextPage && !query.error && <Action label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>;
}
