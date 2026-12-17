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
    <h2 className="text-2xl font-semibold">{t("incidents")}</h2>
    <Declare client={client} scope={scope} user={user} locale={locale} />
    <div className="flex flex-wrap gap-2">
      {[undefined, ...statuses].map(status => <Action key={status ?? "all"} label={t(status ?? "all")}
        variant={status === selection.status ? "primary" : "secondary"}
        onPress={() => { select({ status }); }} />)}
    </div>
    {query.isSuccess && items?.length === 0 && <p role="status">{t("noIncidents")}</p>}
    {query.isSuccess && <ul className="grid gap-3">
      {items?.map(item => <li key={item.id} className="grid gap-2 rounded-lg bg-surface-raised p-4">
        <bdi className="wrap-anywhere font-mono">{item.code}</bdi>
        <Action variant="secondary" label={item.name} onPress={() => { select({ status: selection.status, incident: item.id }); }} />
        <p>{t(item.disaster_type)} · {t(item.status)}</p>
        {item.is_historical && <p>{t("historical")}</p>}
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
  return <section className="grid min-inline-0 gap-4">
    {failed && <p role="alert">{locale.t("errors.unknown")}</p>}
    {user.permissions.includes("incident.view") && !selection.incident && <RecoveryBoundary locale={locale}>
      <Action variant="secondary" label={locale.t("reportShared")} onPress={() => { showShared(!shared); }} />
      {shared && <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
        <ReportPanel client={client} locale={locale} scope={scope} />
      </Suspense>}
    </RecoveryBoundary>}
    {selection.incident ? <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
      <IncidentDetail key={selection.incident} {...props} id={selection.incident} />
    </Suspense> : <IncidentList {...props} />}
  </section>;
}
