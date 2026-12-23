import { ChevronDown, ChevronUp, CircleCheck, MapPinned, Radio, RefreshCw, Siren, Trash2, X } from "lucide-react-native";
import { FieldReports } from "./reports";
import { IngestStatus } from "../ingest/batches";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { ApiError, limits, savedProblem, sos, useIncidents, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { FieldPanel, SectionHeading, Action, RecoveryBoundary, times } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { useFieldLive } from "../field-live";
import { EntryGhost, Known } from "../ghosts";
import { Status, report } from "../status";
import { SharePosition } from "../tracking/share";
import { SosForm } from "./form";
import type { Queue } from "./queue";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; user: Profile; locale: Locale; queue: Queue; saving: (busy: boolean) => void }
const states = {
  queued: "sosQueued", sending: "sosSending", unconfirmed: "sosUnconfirmed",
  confirmed: "sosConfirmed", review: "sosReview", expired: "sosExpired",
} as const;

function Reason({ locale, code }: { locale: Locale; code: string | null }) {
  const key = savedProblem(code);
  return key ? <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{locale.t(key)}</Text> : null;
}

function Alerts({ client, scope, locale, incident }: Pick<Props, "client" | "locale"> & { scope: Scope; incident: string }) {
  const [api] = useState(() => sos(client, scope, incident));
  const query = api.useAlerts();
  const rows = query.data?.pages.flatMap(page => page.items).filter(row => row.user_id === scope.actor);
  const { refetch } = query;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refetch().catch(report);
    });
    return () => { subscription.remove(); };
  }, [refetch]);
  return <View className="gap-3 border-bs border-border pbs-4">
    <SectionHeading icon={Radio} label={locale.t("sosResponse")} />
    <Status locale={locale} query={query} pending={times(2, index => <EntryGhost key={index} accent />)} />
    {query.isSuccess && !rows?.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{locale.t("noRecords")}</Text>}
    {query.isSuccess && rows?.map(row => <View key={row.id} className="gap-1 border-s-2 border-accent ps-3">
      <Text className="font-sans text-base font-semibold text-fg">{locale.t(row.status)}</Text>
      <Text className="font-sans text-sm text-fg-muted">{new Date(row.triggered_at).toLocaleString(locale.locale)}</Text>
    </View>)}
    {query.shifted && <Action icon={ChevronUp} variant="quiet" label={locale.t("firstPage")} disabled={query.isFetching}
      onPress={() => { query.restart().catch(report); }} />}
    {!query.error && query.hasNextPage && <Action icon={ChevronDown} variant="quiet" label={locale.t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>;
}

function SelectedSos({ client, scope, locale, queue, incident, receipt }: Pick<Props, "client" | "locale" | "queue"> &
  { scope: Scope; incident: string; receipt?: string }) {
  const live = useFieldLive(client, scope, incident);
  if (live === "denied") return <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{locale.t("denied")}</Text>;
  return <FieldPanel tone="critical">
    <Text className="font-sans text-sm font-semibold text-fg">{locale.t(live)}</Text>
    <SosForm client={client} scope={scope} incident={incident} queue={queue} locale={locale} />
    <RecoveryBoundary locale={locale}>
      <Alerts key={receipt ?? incident} incident={incident} scope={scope} client={client} locale={locale} />
    </RecoveryBoundary>
  </FieldPanel>;
}

export function SosPanel({ client, user, locale, queue, saving }: Props) {
  const { t } = locale;
  const canReportHazard = user.permissions.includes("hazard.report");
  const canPropose = user.permissions.includes("assessment.propose");
  const reports = user.permissions.includes("incident.view") && (canReportHazard || canPropose);
  const alerts = user.permissions.includes("sos.raise");
  const positions = user.permissions.includes("position.share");
  const [scope] = useState<Scope>(() => ({ channel: "mobile", actor: user.id, agency: user.agency?.id }));
  const query = useIncidents(client, scope, { participation_status: "ACTIVE" });
  const [selected, select] = useState<string>();
  const [discarding, confirm] = useState<string>();
  const [visible, expand] = useState(5);
  const rows = query.data?.pages.flatMap(page => page.items).filter(row => !row.is_historical && row.status !== "CLOSED");
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const incident = !denied && rows?.find(row => row.id === selected);
  const saved = queue.rows?.filter(row => row.lane === "sos");
  const lastReceipt = saved?.find(row => row.state === "confirmed" && row.incident === selected);
  const pending = saved?.filter(row => row.state !== "confirmed" && row.state !== "expired");
  const known = new Map(!denied ? rows?.map(row => [row.id, row.name]) : []);
  const unassigned = user.role_code === "ANALYST" || user.role_code === "FIELD_RESPONDER";
  return <View className="gap-4">
    {alerts && <FieldPanel tone="critical">
      <SectionHeading icon={Siren} label={t("sosAlerts")} />
      {pending && pending.length >= limits.sos - 1 && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("sosCapacity")}</Text>}
      <Action icon={RefreshCw} label={t("sosSync")} disabled={queue.busy} variant="secondary"
        onPress={() => { queue.run().catch(report); }} />
      {saved?.slice(0, visible).map(row => <View key={row.id} className="gap-3 border-bs border-border pbs-4">
        <View className="gap-1">
          <Text accessibilityLiveRegion="polite" className={row.state === "confirmed"
            ? "font-sans text-base font-semibold text-fg"
            : "font-sans text-base font-semibold text-severity-high"}>{t(states[row.state])}</Text>
          <Text className="font-sans text-base text-fg">{known.get(row.incident) ?? row.incident}</Text>
          <Text className="font-sans text-sm text-fg-muted">{new Date(row.queued_at).toLocaleString(locale.locale)}</Text>
        </View>
        <Reason locale={locale} code={row.last_error} />
        {row.state === "review" && (row.last_error === "retry_limit" || row.last_error === "clock_rollback") &&
          <Action icon={RefreshCw} label={t("retry")} disabled={queue.busy}
            onPress={() => { queue.run(box => box.retry(user.id, row.id)).catch(report); }} />}
        {(row.state === "review" || row.state === "expired" || row.state === "confirmed") &&
          (discarding === row.id ? <>
            <Action icon={CircleCheck} label={t("continueAction")} disabled={queue.busy}
              onPress={() => { confirm(undefined); queue.run(box => box.discard(user.id, row.id)).catch(report); }} />
            <Action icon={X} label={t("cancel")} variant="secondary" onPress={() => { confirm(undefined); }} />
          </> : <Action icon={Trash2} label={t("sosDismiss")} disabled={queue.busy} variant="secondary" onPress={() => { confirm(row.id); }} />)}
      </View>)}
      {saved && saved.length > visible && <Action icon={ChevronDown} variant="quiet" label={t("more")}
        onPress={() => { expand(count => count + 5); }} />}
    </FieldPanel>}
    <FieldPanel motif="routes">
      <Text className="font-sans text-base font-medium text-fg">{t(positions || reports ? "positionChoose" : "sosChoose")}</Text>
      <Status query={query} locale={locale} pending={times(2, index => <Known key={index} icon={MapPinned} start long bone="sm" />)} />
      {query.isSuccess && !rows?.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t(unassigned && !query.data.pages[0]?.items.length ? "unassigned" : "noIncidents")}</Text>}
      {query.isSuccess && unassigned && !query.data.pages[0]?.items.length && <Text className="text-center font-sans text-base text-fg-muted">{t("unassignedHelp")}</Text>}
      {!denied && rows?.map(row => <Action icon={MapPinned} start key={row.id} label={row.name} pressed={selected === row.id}
        onPress={() => { select(row.id); }} />)}
      {query.shifted && <Action icon={ChevronUp} variant="quiet" label={locale.t("firstPage")} disabled={query.isFetching}
        onPress={() => { query.restart().catch(report); }} />}
      {!query.error && query.hasNextPage && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
        onPress={() => { query.fetchNextPage().catch(report); }} />}
    </FieldPanel>
    {incident && positions && query.isSuccess && <RecoveryBoundary locale={locale}>
      <SharePosition key={incident.id} actor={user.id} incident={incident.id} client={client} locale={locale} saving={saving} />
    </RecoveryBoundary>}
    {incident && alerts && <SelectedSos key={incident.id} incident={incident.id} scope={scope}
      client={client} locale={locale} queue={queue} receipt={lastReceipt?.id} />}
    {reports && query.isSuccess && query.isFetchedAfterMount && incident && incident.participation_status === "ACTIVE" &&
      <RecoveryBoundary locale={locale}>
        <FieldReports key={incident.id} incident={incident.id} scope={scope} client={client} locale={locale} saving={saving}
          canReportHazard={canReportHazard} canPropose={canPropose} />
      </RecoveryBoundary>}
    {user.permissions.includes("incident.view") && query.isSuccess && query.isFetchedAfterMount && incident &&
      <RecoveryBoundary locale={locale}>
        <IngestStatus key={incident.id} incident={incident.id} scope={scope} client={client} locale={locale} saving={saving}
          canUpload={incident.capabilities.upload && incident.participation_status === "ACTIVE" && user.permissions.includes("imagery.upload")} />
      </RecoveryBoundary>}
  </View>;
}
