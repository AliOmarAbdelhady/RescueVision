import { AlertTriangle, ChevronDown, ChevronUp, ClipboardList, Route, Truck, Users } from "lucide-react-native";
import { AlertGhost, MissionAlerts } from "./alerts";
import { Answer, useAnswers } from "./answer";
import { Progress } from "./progress";
import { AssignedRoute } from "./route";
import { Known } from "../ghosts";
import { report, Status } from "../status";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { mine, missions, teams, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Bone, FieldPanel, SectionHeading, Action, RecoveryBoundary, Skeleton } from "@rescuevision/ui/native";

type Locale = ReturnType<typeof language>;
type Mission = Awaited<ReturnType<ReturnType<typeof missions>["create"]>>;
interface Props { saving?: (busy: boolean) => void; client: Gateway; user: Profile; locale: Locale }

function TeamResponse({ client, user, locale, answers, scope, mission, assignment, team, saving }: Props & {
  answers: ReturnType<typeof useAnswers>; scope: Scope; mission: Mission; assignment: string; team: string;
}) {
  const { t } = locale;
  const members = teams(client, user).useMembers(team);
  const own = members.data?.pages.flatMap(page => page.items).find(row =>
    row.team_id === team && row.user_id === user.id && row.left_at === null);
  const fresh = members.isSuccess && members.isFetchedAfterMount && !members.isFetching;
  return <View className="gap-3">
    <Status locale={locale} query={members} pending={<><Known icon={Users} primary bone="lg" /><Known icon={Users} bone="lg" /></>} />
    {answers.data?.assignment === assignment && (members.isError || (fresh && !own?.is_leader && (own !== undefined || !members.hasNextPage))) &&
      <Answer answers={answers} client={client} scope={scope} locale={locale} saving={saving}
        incident={mission.incident_id} mission={mission.id} assignment={assignment} withdrawn />}
    {fresh && (own?.is_leader ? <Answer answers={answers} client={client} scope={scope} locale={locale} saving={saving} incident={mission.incident_id} mission={mission.id} assignment={assignment} /> :
      !own && members.hasNextPage ? <Action icon={ChevronDown} variant="quiet" label={t("more")} onPress={() => { members.fetchNextPage().catch(report); }} /> :
        <Text className="font-sans text-base text-fg">{t("onlyLeaderAnswers")}</Text>)}
  </View>;
}

function MissionGhost({ locale: { t } }: { locale: Locale }) {
  return <FieldPanel motif="routes"><Skeleton silent label={t("loading")}><View className="gap-3">
    <Known icon={ClipboardList} closed long bone="sm" />
    <View className="flex-row flex-wrap items-center justify-between gap-2">
      <Bone size="md" />
      <View className="rounded-lg bg-accent/10 px-3 py-1"><Bone size="sm" type="font-sans text-sm" /></View>
    </View>
  </View></Skeleton></FieldPanel>;
}

// The parts of one mission. Its buttons depend on what this person may do, and that is known.
function MissionWait({ answered, user, locale: { t } }: Pick<Props, "user" | "locale"> & { answered: boolean }) {
  return <>
    {answered && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noPendingAssignment")}</Text>}
    {user.permissions.includes("incident.view") && <>
      <AlertGhost />
      <Known icon={AlertTriangle} closed label={t("reviewActiveAlerts")} />
      <Known icon={AlertTriangle} closed label={t("alertSeen")} />
      <Known icon={Route} closed label={t("routeInspect")} />
      {user.permissions.includes("mission.update_status") && <Known icon={Truck} closed label={t("missionProgress")} />}
    </>}
  </>;
}

function Assigned({ saving, client, user, locale, scope, mission, refreshing }: Props & { refreshing: boolean; scope: Scope; mission: Mission }) {
  const { t } = locale;
  const [selectedTeam, selectTeam] = useState<string>();
  const label = (team: string) => t("checkTeamLeader").replace("{team}", team);
  const [detail] = useState(() => missions(client, scope, mission.incident_id));
  const query = detail.useMission(mission.id);
  const found = query.isSuccess && query.data.incident_id === mission.incident_id ? query.data : undefined;
  const answers = useAnswers(scope, mission.incident_id, mission.id);
  const pending = found?.assignments.filter(row => found.status === "ASSIGNED" && row.response === "PENDING" && row.released_at === null &&
    (row.user_id === user.id || row.team_id !== null)) ?? [];
  return <View className="gap-3">
    <Status locale={locale} query={query} pending={<MissionWait answered={mission.status !== "ASSIGNED"} user={user} locale={locale} />} />
    {found && !query.hasNextPage && !pending.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noPendingAssignment")}</Text>}
    {found && user.permissions.includes("incident.view") &&
      <RecoveryBoundary locale={locale}><MissionAlerts client={client} scope={scope} locale={locale} incident={mission.incident_id} /></RecoveryBoundary>}
    {found && user.permissions.includes("incident.view") &&
      <AssignedRoute client={client} scope={scope} locale={locale} incident={mission.incident_id} mission={mission.id}
        current={!refreshing && query.fetchStatus === "idle" && ["PLANNED", "ASSIGNED", "IN_PROGRESS"].includes(found.status)
          ? found.active_route_id : null} />}
    {found && user.permissions.includes("incident.view") && user.permissions.includes("mission.update_status") &&
      <Progress client={client} scope={scope} locale={locale} mission={found.id} incident={mission.incident_id}
        status={found.status} refreshing={refreshing || query.isFetching} saving={saving} />}
    {found && query.hasNextPage && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
    {found && answers.isError && <Status locale={locale} query={answers} />}
    {found && answers.data && !query.hasNextPage && (!user.permissions.includes("mission.update_status") || !pending.some(row => row.id === answers.data?.assignment)) &&
      <Answer answers={answers} client={client} scope={scope} locale={locale} saving={saving} incident={mission.incident_id}
        mission={mission.id} assignment={answers.data.assignment} withdrawn />}
    {answers.isSuccess && user.permissions.includes("mission.update_status") && pending.map(row => row.team_id ?
      <View key={row.id} className="gap-3 border-bs border-border pbs-4">
        <Action icon={Users} expanded={selectedTeam === row.id} variant="secondary" label={label(row.team_id)}
          onPress={() => { selectTeam(selectedTeam === row.id ? undefined : row.id); }} />
        {selectedTeam === row.id && !refreshing && !query.isFetching &&
          <TeamResponse answers={answers} saving={saving} scope={scope} client={client} user={user} locale={locale} mission={mission}
            assignment={row.id} team={row.team_id} />}
      </View> : <Answer key={row.id} answers={answers} client={client} scope={scope} locale={locale} saving={saving} incident={mission.incident_id} mission={mission.id} assignment={row.id} />)}
  </View>;
}

export function useMissionRows(props: Props) {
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
  return [<FieldPanel motif="routes" key="mission-header">
    <SectionHeading icon={ClipboardList} label={t("myMissions")} />
    <Status locale={locale} query={query} />
    {query.isSuccess && !rows?.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
    {query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={query.isFetching}
      onPress={() => { select(undefined); query.restart().catch(report); }} />}
  </FieldPanel>, ...(query.isLoading ? [<MissionGhost key="pending" locale={locale} />] : []), ...(rows ?? []).map(row => <FieldPanel motif="routes" key={"mission-" + row.id}>
      <Action icon={ClipboardList} expanded={selected === row.id} variant={selected === row.id ? "primary" : "secondary"} label={row.title} onPress={() => { select(selected === row.id ? undefined : row.id); }} />
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="shrink font-sans text-base font-medium text-fg">{t(row.mission_type)}</Text>
        <Text className="rounded-lg bg-accent/10 px-3 py-1 font-sans text-sm font-semibold text-accent">{t(row.status)}</Text>
      </View>
      {selected === row.id && <Assigned {...props} refreshing={query.fetchStatus !== "idle"} scope={scope} mission={row} />}
    </FieldPanel>), <View key="mission-footer">
    {query.isFetchingNextPage && !query.error && <MissionGhost locale={locale} />}
    {query.hasNextPage && !query.error && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>];
}

export function MyMissions(props: Props) {
  return <View className="gap-3">{useMissionRows(props)}</View>;
}
