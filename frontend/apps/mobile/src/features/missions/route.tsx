import { useState } from "react";
import { Text, View } from "react-native";
import { routes, useIncident, type Gateway, type Scope, type Routes } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, RecoveryBoundary } from "@rescuevision/ui/native";
import { useFieldLive } from "../field-live";
import { Status } from "../status";
import { routePairs } from "./route-bounds";
import { RouteContext } from "./route-context";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; scope: Scope; locale: Locale; incident: string; mission: string; current: string | null }
type Row = NonNullable<ReturnType<Routes["useAssigned"]>["data"]>;

function Directions({ row, locale, ...context }: { row: Row; locale: Locale } & Pick<Props, "client" | "scope" | "incident">) {
  const { t } = locale;
  const [shown, show] = useState(false);
  const [offset, move] = useState(0);
  const unknown = new Set(row.unverified);
  const road = (id: number) => t("roadId").replace("{id}", String(id));
  const estimate = t("routeEstimate").replace("{length}", row.length_m.toLocaleString(locale.locale))
      .replace("{seconds}", row.est_travel_s.toLocaleString(locale.locale));
  return <View className="gap-3">
    <Text className="font-sans text-lg font-semibold text-fg">{estimate}</Text>
    <Action label={t(shown ? "fieldHideRoute" : "fieldShowRoute")} variant="secondary" onPress={() => { show(!shown); }} />
    {shown && <RecoveryBoundary locale={locale}>
      <Text className="font-sans text-sm text-fg-muted">{t("fieldRouteOnly")}</Text>
      {!!unknown.size && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("routeMapUnknown")}</Text>}
      {routePairs(row.coordinates) ? <RouteContext {...context} points={row.coordinates} locale={locale} /> :
          <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("mapUnavailable")}</Text>}
    </RecoveryBoundary>}
    <Text accessibilityRole="header" className="font-sans text-lg font-semibold text-fg">{t("routeSegments")}</Text>
    {row.segment_ids.slice(offset, offset + 25).map((id, index) =>
      <Text key={index} className="font-sans text-base text-fg">{road(id)}
        {unknown.has(id) && " · " + t("routeUnknown")}</Text>)}
    {offset > 0 && <Action label={t("previousSegments")} onPress={() => { move(offset - 25); }} />}
    {offset + 25 < row.segment_ids.length && <Action label={t("nextSegments")} onPress={() => { move(offset + 25); }} />}
  </View>;
}

function LiveRoute({ client, scope, locale, incident, mission, current }: Props) {
  const { t } = locale;
  const live = useFieldLive(client, scope, incident);
  const access = useIncident(client, scope, incident);
  const query = routes(client, scope, incident, mission).useAssigned();
  const item = access.data?.pages[0];
  if (live === "denied") return <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("denied")}</Text>;
  const available = live === "live" && access.isSuccess && access.isFetchedAfterMount && access.fetchStatus === "idle" && query.fetchStatus === "idle" &&
    item && !item.is_historical && item.status !== "CLOSED" && item.participation_status === "ACTIVE";
  const row = query.isSuccess && query.isFetchedAfterMount && query.fetchStatus === "idle" ? query.data : undefined;
  return <View className="gap-3">
    <Text className="font-sans text-base text-fg">{t(live)}</Text>
    {!access.isSuccess && <Status locale={locale} query={access} />}
    <Status locale={locale} query={query} />
    {!available && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("routeUnavailable")}</Text>}
    {available && row === null && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
    {available && row && (current === row.id && row.status === "ACTIVE" && !row.invalidated_by_alert_id ?
      <Directions client={client} scope={scope} incident={incident} key={row.id} row={row} locale={locale} /> :
      <View className="gap-3">
        <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t("routeStop")}</Text>
        {row.alert_title && <Text className="font-sans text-base text-fg">{row.alert_title}</Text>}
      </View>)}
  </View>;
}

export function AssignedRoute(props: Props) {
  const [open, toggle] = useState(false);
  return <View className="gap-3">
    <Action variant="secondary" label={props.locale.t(open ? "hideRoute" : "routeInspect")} onPress={() => { toggle(!open); }} />
    {open && <LiveRoute {...props} />}
  </View>;
}
