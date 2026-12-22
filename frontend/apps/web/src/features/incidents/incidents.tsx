import { Activity, CircleCheck, Files, ListFilter, ShieldCheck, ChevronRight, MapPinned, Inbox } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { receivesOffers, useIncidents, type Profile, type Scope } from "@rescuevision/api";
import { Controls, type Props } from "./incident-controls";
import { Skeleton, Action, RecoveryBoundary } from "@rescuevision/ui";
import { Find } from "./find";
import { Declare } from "./manage";
import { OffersPanel } from "./offers";
import { incidentSearch, statuses, type Selection } from "./search";

const statusIcons = { all: ListFilter, ACTIVE: Activity, CONTAINED: ShieldCheck, CLOSED: CircleCheck };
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
    <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><MapPinned aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t(user.role_code === "PLATFORM_ADMIN" ? "incidents" : "myIncidents")}</h2>
    <Declare client={client} scope={scope} user={user} locale={locale} />
    <Find locale={locale} label={t("incidentSearch")} find={find} />
    <div data-segments="" className="flex flex-wrap gap-1">
      {[undefined, ...statuses].map(status => <Action icon={statusIcons[status ?? "all"]} key={status ?? "all"} label={t(status ?? "all")}
        pressed={status === selection.status} variant={status === selection.status ? "primary" : "secondary"}
        onPress={() => { select({ status }); }} />)}
    </div>
    {query.isSuccess && items?.length === 0 && <p className="py-6 text-center text-fg-muted" role="status"><Inbox aria-hidden className="mx-auto mbe-2 block-6 inline-6" />{t(unassigned ? "unassigned" : "noIncidents")}
      {unassigned && <><br />{t("unassignedHelp")}</>}</p>}
    {query.isSuccess && <ul data-register="" className="divide-y divide-border">
      {items?.map(item => <li key={item.id} className="grid min-inline-0 items-center gap-2 py-3 @2xl:grid-cols-6 @2xl:gap-4">
        <bdi className="wrap-anywhere font-mono text-sm text-fg-muted">{item.code}</bdi>
        <div className="flex min-inline-0 items-center gap-2 @2xl:col-span-3">
          <Action variant="secondary" label={item.name} onPress={() => { select({ status: selection.status, incident: item.id }); }} />
          <ChevronRight aria-hidden className="block-4 inline-4 shrink-0 text-accent rtl:rotate-180" />
        </div>
        <div className="text-sm @2xl:col-span-2">
          <div className="flex flex-wrap items-center gap-2"><span>{t(item.disaster_type)}</span>
            <span data-level={item.severity} className="text-sm font-semibold">{t("severity")} {item.severity.toLocaleString(locale.locale)}</span>
            <span className="rounded-full border border-border bg-field px-3 py-1 text-xs font-medium">{t(item.status)}</span>
          </div>
          {item.is_historical && <p className="text-fg-muted">{t("historical")}</p>}
        </div>
      </li>)}
    </ul>}
    <Controls query={query} locale={locale} />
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
    {selection.incident ? <Suspense fallback={<Skeleton shape="incident" label={locale.t("loading")} />}>
      <IncidentDetail key={selection.incident} {...props} id={selection.incident} />
    </Suspense> : <>
      {receivesOffers(user.role_code) && <RecoveryBoundary locale={locale}>
        <OffersPanel client={client} scope={scope} locale={locale} open={incident => { select({ incident }); }} />
      </RecoveryBoundary>}
      <IncidentList {...props} />
    </>}
    {user.permissions.includes("incident.view") && !selection.incident && <RecoveryBoundary locale={locale}>
      <Action icon={Files} variant="secondary" expanded={shared} label={locale.t("reportShared")} onPress={() => { showShared(!shared); }} />
      {shared && <Suspense fallback={<Skeleton shape="rows" label={locale.t("loading")} />}>
        <ReportPanel client={client} locale={locale} scope={scope} />
      </Suspense>}
    </RecoveryBoundary>}
  </section>;
}
