import { Files, Inbox } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { receivesOffers, useIncidents, type Profile, type Scope } from "@rescuevision/api";
import { Controls, type Props } from "./incident-controls";
import { Skeleton, Action, RecoveryBoundary } from "@rescuevision/ui";
import { Find } from "./find";
import { Declare } from "./manage";
import { OffersPanel } from "./offers";
import { incidentSearch, type Selection } from "./search";
import { ItemsGhost, ListItem, ListTitle, StatusTabs } from "./list";
import { IncidentGhost } from "./ghosts";
import { SharedReportsGhost } from "./shelf-ghosts";

const IncidentDetail = lazy(() => import("./incident-detail"));
const ReportPanel = lazy(() => import("./reports"));

export function IncidentList({ client, scope, user, locale, selection, select }: Props) {
  const { t } = locale;
  const [q, find] = useState<string>();
  const query = useIncidents(client, scope, { status: selection.status, q });
  const items = query.data?.pages.flatMap(page => page.items);
  // These roles see only the incidents they are assigned to (docs/ingest-plan/02).
  const unassigned = !selection.status && !q && (user.role_code === "ANALYST" || user.role_code === "FIELD_RESPONDER");
  return <>
    <ListTitle user={user} locale={locale} />
    <Declare client={client} scope={scope} user={user} locale={locale} />
    <Find locale={locale} label={t("incidentSearch")} find={find} />
    <StatusTabs locale={locale} status={selection.status} select={status => { select({ status }); }} />
    {query.isSuccess && items?.length === 0 && <p className="py-6 text-center text-fg-muted" role="status"><Inbox aria-hidden className="mx-auto mbe-2 block-6 inline-6" />{t(unassigned ? "unassigned" : "noIncidents")}
      {unassigned && <><br />{t("unassignedHelp")}</>}</p>}
    {query.isSuccess && <ul data-register="" className="divide-y divide-border">
      {items?.map(item => <ListItem key={item.id} code={item.code}
        name={<Action variant="secondary" label={item.name} onPress={() => { select({ status: selection.status, incident: item.id }); }} />}
        type={t(item.disaster_type)} state={t(item.status)}
        severity={<span data-level={item.severity} className="text-sm font-semibold">{t("severity")} {item.severity.toLocaleString(locale.locale)}</span>}
        note={item.is_historical && <p className="text-fg-muted">{t("historical")}</p>} />)}
    </ul>}
    <Controls query={query} locale={locale} pending={<ItemsGhost />} />
  </>;
}

export function Incidents({ client, user, locale }: Pick<Props, "client" | "locale"> & { user: Profile }) {
  const selection = useSearch({ strict: false, select: incidentSearch });
  const navigate = useNavigate();
  const [failed, fail] = useState(false);
  const [shared, showShared] = useState(false);
  const scope: Scope = { channel: "web", actor: user.id, agency: user.agency?.id };
  function select(next: Selection) {
    fail(false);
    navigate({ to: "/", search: next, resetScroll: selection.incident !== next.incident }).catch(() => { fail(true); });
  }
  const props = { client, locale, selection, scope, select, user };
  return <section id="incidents" tabIndex={-1} data-panel="" className="@container grid min-inline-0 gap-4 wrap-anywhere">
    {failed && <p role="alert">{locale.t("errors.unknown")}</p>}
    {selection.incident ? <Suspense fallback={<Skeleton label={locale.t("loading")}><IncidentGhost user={user} locale={locale} /></Skeleton>}>
      <IncidentDetail key={selection.incident} {...props} id={selection.incident} />
    </Suspense> : <>
      {receivesOffers(user.role_code) && <RecoveryBoundary locale={locale}>
        <OffersPanel client={client} scope={scope} locale={locale} open={incident => { select({ incident }); }} />
      </RecoveryBoundary>}
      <IncidentList {...props} />
    </>}
    {user.permissions.includes("incident.view") && !selection.incident && <RecoveryBoundary locale={locale}>
      <Action icon={Files} variant="secondary" expanded={shared} label={locale.t("reportShared")} onPress={() => { showShared(!shared); }} />
      {shared && <Suspense fallback={<Skeleton label={locale.t("loading")}><SharedReportsGhost locale={locale} /></Skeleton>}>
        <ReportPanel client={client} locale={locale} scope={scope} />
      </Suspense>}
    </RecoveryBoundary>}
  </section>;
}
