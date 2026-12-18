import { MapPinned } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useIncidents, type Profile, type Scope } from "@rescuevision/api";
import { Controls, type Props } from "./incident-controls";
import { Action, RecoveryBoundary } from "@rescuevision/ui";
import { Declare } from "./manage";
import { incidentSearch, statuses, type Selection } from "./search";

const IncidentDetail = lazy(() => import("./incident-detail"));
const ReportPanel = lazy(() => import("./reports"));

export function IncidentList({ client, scope, user, locale, selection, select }: Props) {
  const { t } = locale;
  const query = useIncidents(client, scope, { status: selection.status });
  const items = query.data?.pages.flatMap(page => page.items);
  return <>
    <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><MapPinned aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t("incidents")}</h2>
    <Declare client={client} scope={scope} user={user} locale={locale} />
    <div className="flex flex-wrap gap-2">
      {[undefined, ...statuses].map(status => <Action key={status ?? "all"} label={t(status ?? "all")}
        variant={status === selection.status ? "primary" : "secondary"}
        onPress={() => { select({ status }); }} />)}
    </div>
    {query.isSuccess && items?.length === 0 && <p className="py-6 text-center text-fg-muted" role="status">{t("noIncidents")}</p>}
    {query.isSuccess && <ul className="divide-y divide-border">
      {items?.map(item => <li key={item.id} className="grid min-inline-0 items-center gap-2 py-3 @2xl:grid-cols-6 @2xl:gap-4">
        <bdi className="wrap-anywhere font-mono text-sm text-fg-muted">{item.code}</bdi>
        <div className="grid min-inline-0 @2xl:col-span-3">
          <Action variant="secondary" label={item.name} onPress={() => { select({ status: selection.status, incident: item.id }); }} />
        </div>
        <div className="text-sm @2xl:col-span-2">
          <p>{t(item.disaster_type)} · {t(item.status)}</p>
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
  return <section className="@container grid min-inline-0 gap-4 wrap-anywhere">
    {failed && <p role="alert">{locale.t("errors.unknown")}</p>}
    {user.permissions.includes("incident.view") && !selection.incident && <RecoveryBoundary locale={locale}>
      <Action variant="secondary" expanded={shared} label={locale.t("reportShared")} onPress={() => { showShared(!shared); }} />
      {shared && <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
        <ReportPanel client={client} locale={locale} scope={scope} />
      </Suspense>}
    </RecoveryBoundary>}
    {selection.incident ? <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
      <IncidentDetail key={selection.incident} {...props} id={selection.incident} />
    </Suspense> : <IncidentList {...props} />}
  </section>;
}
