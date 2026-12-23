import { AlertTriangle, BellRing, ChevronDown, ChevronUp, ShieldAlert } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { alerts, type Alerts, type Gateway, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Bone, SectionHeading, Action, Skeleton, times } from "@rescuevision/ui/native";
import { useFieldLive } from "../field-live";
import { Known } from "../ghosts";
import { report, Status } from "../status";

type Locale = ReturnType<typeof language>;
interface Panel { api: Alerts; locale: Locale; status: "ACTIVE" | "ACKNOWLEDGED" }

function Closure({ api, locale, status, id }: Panel & { id: string }) {
  const query = api.useDetail(id);
  const [offset, move] = useState(0);
  const { t } = locale;
  const row = query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" ? query.data : undefined;
  const road = (value: number) => t("roadId").replace("{id}", String(value));
  return <View className="gap-3">
    <Status locale={locale} query={query} pending={<>
      <Bone size="md" type="font-mono text-sm" />
      <SectionHeading icon={ShieldAlert} label={t("alertSegments")} />
      {times(3, index => <View key={index} className="border-s-2 border-severity-critical ps-3"><Bone size="sm" /></View>)}
    </>} />
    {row && (row.status !== status ? <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("stale")}</Text> : <>
      <Text className="font-mono text-sm text-fg">{row.rule_code}</Text>
      {row.assets.some(asset => asset.power_state === "UNKNOWN") && <Text className="font-sans text-base font-medium text-severity-high">{t("powerUnknown")}</Text>}
      {row.assets.some(asset => asset.treated_as_energized) && <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t("alertTreatedLive")}</Text>}
      <SectionHeading icon={ShieldAlert} label={t("alertSegments")} />
      {!row.closed_segments.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
      {row.closed_segments.slice(offset, offset + 25).map(segment => <Text key={segment} className="border-s-2 border-severity-critical ps-3 font-sans text-base text-fg">{road(segment)}</Text>)}
      {offset > 0 && <Action icon={ChevronUp} variant="quiet" label={t("previousSegments")} onPress={() => { move(offset - 25); }} />}
      {offset + 25 < row.closed_segments.length && <Action icon={ChevronDown} variant="quiet" label={t("nextSegments")} onPress={() => { move(offset + 25); }} />}
    </>)}
  </View>;
}

// The warning of an active alert, before its name is known.
export function AlertGhost() {
  return <View className="rounded-md bg-severity-critical/10 p-3"><Bone size="full" /><Bone size="sm" /></View>;
}

function Warnings({ api, locale, status, live }: Panel & { live: boolean }) {
  const { t } = locale;
  const query = api.useAlerts(status);
  const [selected, choose] = useState<string>();
  const [expanded, expand] = useState(false);
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  const first = rows?.[0];
  return <View className="gap-3">
    {first && <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t(status === "ACTIVE" ? "alertActive" : "alertSeen")} · {first.title}</Text>}
    {query.isPending && query.isFetching && status === "ACTIVE" && <Skeleton silent={expanded} label={t("loading")}><AlertGhost /></Skeleton>}
    <Action icon={AlertTriangle} expanded={expanded} variant="secondary" label={t(expanded ? "hideAlerts" : status === "ACTIVE" ? "reviewActiveAlerts" : "alertSeen")}
      onPress={() => { choose(undefined); expand(!expanded); }} />
    {(expanded || query.isError) && <Status locale={locale} query={query} pending={times(2, index =>
      <View key={index} className="gap-3 border-bs border-border pbs-4"><Known icon={BellRing} closed bone="xl" /></View>)} />}
    {expanded && rows && <>
      {!rows.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
      {query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} onPress={() => { query.restart().catch(report); }} />}
      {rows.map(row => <View key={row.id} className="gap-3 border-bs border-border pbs-4">
        <Action icon={BellRing} expanded={selected === row.id} variant="secondary" label={row.title} disabled={!live || query.fetchStatus !== "idle"}
          onPress={() => { choose(selected === row.id ? undefined : row.id); }} />
        {live && selected === row.id && query.fetchStatus === "idle" && <Closure api={api} locale={locale} status={status} id={row.id} />}
      </View>)}
      {query.hasNextPage && <Action icon={ChevronDown} variant="quiet" disabled={query.isFetching} label={t("more")}
        onPress={() => { query.fetchNextPage().catch(report); }} />}
    </>}
  </View>;
}

export function MissionAlerts({ client, scope, locale, incident }: {
  client: Gateway; scope: Scope; locale: Locale; incident: string;
}) {
  const live = useFieldLive(client, scope, incident);
  const api = alerts(client, scope, incident);
  if (live === "denied") return <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{locale.t("denied")}</Text>;
  return <View className="gap-3">
    {live !== "live" && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{locale.t(live)}</Text>}
    <Warnings api={api} locale={locale} status="ACTIVE" live={live === "live"} />
    <Warnings api={api} locale={locale} status="ACKNOWLEDGED" live={live === "live"} />
  </View>;
}
