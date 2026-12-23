import { ArrowUp, ArrowUpLeft, ArrowUpRight, ChevronDown, ChevronUp, CornerUpLeft, CornerUpRight, ListOrdered, MapPinned, Navigation, Route, Undo2, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import { routes, useIncident, type Gateway, type RouteStep, type Scope, type Routes } from "@rescuevision/api";
import { distance, fill, minutes, type language } from "@rescuevision/i18n";
import { Bone, SectionHeading, Action, RecoveryBoundary, Skeleton, Slab, times } from "@rescuevision/ui/native";
import { useFieldLive } from "../field-live";
import { Known } from "../ghosts";
import { Status } from "../status";
import { routePairs } from "./route-bounds";
import { RouteContext } from "./route-context";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; scope: Scope; locale: Locale; incident: string; mission: string; current: string | null }
type Row = NonNullable<ReturnType<Routes["useAssigned"]>["data"]>;

const signs: Record<RouteStep["turn"], LucideIcon> = {
  DEPART: Navigation, CONTINUE: ArrowUp, SLIGHT_LEFT: ArrowUpLeft, SLIGHT_RIGHT: ArrowUpRight, LEFT: CornerUpLeft, RIGHT: CornerUpRight,
  SHARP_LEFT: CornerUpLeft, SHARP_RIGHT: CornerUpRight, UTURN: Undo2,
};
function Turns({ steps, locale }: { steps: readonly RouteStep[]; locale: Locale }) {
  const { t } = locale;
  const accent = useNativeVariable("--rs-accent");
  return <View>{steps.map((step, index) => {
    const Sign = signs[step.turn];
    const words = fill(t(`turn${step.turn}`), { street: step.street ?? t("mapUnnamed") });
    return <View key={index} className="flex-row items-center gap-3 border-bs border-border py-3">
      <View accessible={false} className="block-11 inline-11 items-center justify-center rounded-full bg-field">
        <Sign color={typeof accent === "string" ? accent : undefined} />
      </View>
      <Text className="flex-1 font-sans text-base font-medium text-fg">{words}</Text>
      <Text className="font-sans text-sm text-fg-muted">{distance(locale, step.length_m)}</Text>
    </View>;
  })}</View>;
}

function Directions({ row, locale, ...context }: { row: Row; locale: Locale } & Pick<Props, "client" | "scope" | "incident">) {
  const { t } = locale;
  const [shown, show] = useState(false);
  // A service from before directions existed sends none.
  const steps = (row.steps as RouteStep[] | undefined) ?? [];
  const [listed, list] = useState(!steps.length);
  return <View className="gap-3">
    <View className="flex-row items-center justify-between gap-3 rounded-xl bg-field p-3">
      <Text className="font-sans text-xl font-semibold text-fg">{minutes(locale, row.est_travel_s)}</Text>
      <Text className="font-sans text-base text-fg-muted">{distance(locale, row.length_m)}</Text>
    </View>
    <Action icon={MapPinned} expanded={shown} label={t(shown ? "fieldHideRoute" : "fieldShowRoute")} variant="secondary" onPress={() => { show(!shown); }} />
    {shown && <RecoveryBoundary locale={locale}>
      <Text className="font-sans text-sm text-fg-muted">{t("fieldRouteOnly")}</Text>
      {row.unverified.length > 0 && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("routeMapUnknown")}</Text>}
      {routePairs(row.coordinates) ? <RouteContext {...context} points={row.coordinates} locale={locale} /> :
          <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("mapUnavailable")}</Text>}
    </RecoveryBoundary>}
    {steps.length > 0 && <>
      <SectionHeading icon={Route} label={t("mapSteps")} />
      <Turns steps={steps} locale={locale} />
      <Action icon={ListOrdered} expanded={listed} variant="secondary" label={t(listed ? "fieldRoadsHide" : "fieldRoadsShow")} onPress={() => { list(!listed); }} />
    </>}
    {listed && <Segments row={row} locale={locale} />}
  </View>;
}

function DirectionsGhost({ locale: { t } }: { locale: Locale }) {
  return <>
    <View className="flex-row items-center justify-between gap-3 rounded-xl bg-field p-3">
      <Bone size="sm" type="font-sans text-xl" /><Bone size="sm" />
    </View>
    <Known icon={MapPinned} closed label={t("fieldShowRoute")} />
    <SectionHeading icon={Route} label={t("mapSteps")} />
    <View>{times(4, index => <View key={index} className="flex-row items-center gap-3 border-bs border-border py-3">
      <Slab className="block-11 inline-11 rounded-full" />
      <View className="flex-1"><Bone size={index % 2 ? "md" : "lg"} /></View>
      <Bone size="xs" type="font-sans text-sm" />
    </View>)}</View>
  </>;
}

function Segments({ row, locale }: { row: Row; locale: Locale }) {
  const { t } = locale;
  const [offset, move] = useState(0);
  const unknown = new Set(row.unverified);
  const road = (id: number) => t("roadId").replace("{id}", String(id));
  return <View className="gap-3">
    <SectionHeading icon={Route} label={t("routeSegments")} />
    <View>
      {row.segment_ids.slice(offset, offset + 25).map((id, index) => {
        const position = offset + index;
        const unverified = unknown.has(id);
        return <View key={position} className="flex-row gap-3">
          <View className="items-center">
            <View className={unverified
              ? "min-block-9 min-inline-9 items-center justify-center rounded-full border border-severity-high bg-severity-high/10 px-1"
              : "min-block-9 min-inline-9 items-center justify-center rounded-full border border-gold/50 bg-field px-1"}>
              <Text className="font-mono text-sm font-medium text-fg">{(position + 1).toLocaleString(locale.locale)}</Text>
            </View>
            {position + 1 < row.segment_ids.length && <View className="inline-0.5 flex-1 bg-border" />}
          </View>
          <View className="flex-1 gap-1 pbs-1 pbe-4">
            <Text className="font-sans text-base font-semibold text-fg">{road(id)}</Text>
            {unverified && <Text className="font-sans text-sm font-semibold text-severity-high">{t("routeUnknown")}</Text>}
          </View>
        </View>;
      })}
    </View>
    {offset > 0 && <Action icon={ChevronUp} variant="quiet" label={t("previousSegments")} onPress={() => { move(offset - 25); }} />}
    {offset + 25 < row.segment_ids.length && <Action icon={ChevronDown} variant="quiet" label={t("nextSegments")} onPress={() => { move(offset + 25); }} />}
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
  const waiting = (query.isPending && query.isFetching) || (access.isPending && access.isFetching);
  return <View className="gap-3">
    <Text className="font-sans text-base text-fg">{t(live)}</Text>
    {access.isError && <Status locale={locale} query={access} />}
    <Status locale={locale} query={query} pending={<DirectionsGhost locale={locale} />} />
    {waiting && !query.isPending && <Skeleton label={t("loading")}><View className="gap-3"><DirectionsGhost locale={locale} /></View></Skeleton>}
    {!available && !waiting && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("routeUnavailable")}</Text>}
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
    <Action icon={Route} expanded={open} variant="secondary" label={props.locale.t(open ? "hideRoute" : "routeInspect")} onPress={() => { toggle(!open); }} />
    {open && <LiveRoute {...props} />}
  </View>;
}
