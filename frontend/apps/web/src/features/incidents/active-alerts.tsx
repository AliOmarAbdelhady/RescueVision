import { MapPinned, BellRing } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ApiError, useActiveAlerts, type Gateway, type Profile } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { Results } from "../common";
import type { Locale } from "./manage";
import { Lines } from "../ghosts";
import { AlertStrip, AlertStripWait } from "./active-strip";

interface Props { client: Gateway; user: Profile; locale: Locale }

function Feed({ client, user, locale }: Props) {
  const query = useActiveAlerts(client, { actor: user.id, agency: user.agency?.id, channel: "web" });
  const { t } = locale;
  const navigate = useNavigate();
  const [expanded, expand] = useState(false);
  const [failed, fail] = useState(false);
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const rows = !denied && query.isFetchedAfterMount ? query.data?.pages.flatMap(page => page.items) : undefined;
  const first = rows?.[0];
  function open(incident: string) {
    fail(false);
    navigate({ to: "/", search: { incident } }).then(() => { expand(false); }).catch(() => { fail(true); });
  }
  if (!first) return <AlertStrip locale={locale}>
    <Results query={query} locale={locale} empty held={query.isSuccess && !query.isFetchedAfterMount} pending={<AlertStripWait />}>{null}</Results>
  </AlertStrip>;
  return <aside aria-label={t("alertActive")} className="grid min-inline-0 gap-2 rounded-lg border border-severity-critical/50 bg-surface p-3 shadow-panel">
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="line-clamp-2 min-inline-0 flex-1 wrap-anywhere font-semibold text-severity-critical">
        {t("alertActive")} · <bdi>{first.incident_name}</bdi> · <bdi>{first.title}</bdi>
      </p>
      {query.error && <strong>{t("stale")}</strong>}
      <Action icon={BellRing} expanded={expanded} label={t(expanded ? "hideAlerts" : "reviewActiveAlerts")} variant="secondary" onPress={() => { expand(!expanded); }} />
    </div>
    {expanded && <div className="max-block-64 overflow-y-auto overscroll-contain p-2">
      {failed && <p role="alert">{t("errors.unknown")}</p>}
      <Results query={query} locale={locale} pending={<Lines sizes={["xl", "lg"]} />}>
        <ul className="grid gap-3">
          {rows.map(row => <li key={row.id} className="grid gap-2 border-bs border-border pbs-3">
            <strong className="min-inline-0 wrap-anywhere"><bdi>{row.incident_name}</bdi> · <bdi>{row.title}</bdi></strong>
            <p>{t("severity")} {row.severity.toLocaleString(locale.locale)} · <time dateTime={row.triggered_at}>{new Date(row.triggered_at).toLocaleString(locale.locale)}</time></p>
            <Action icon={MapPinned} label={t("openIncident")} disabled={!query.isSuccess || query.fetchStatus !== "idle"} variant="secondary" onPress={() => { open(row.incident_id); }} />
          </li>)}
        </ul>
      </Results>
    </div>}
  </aside>;
}

export default function ActiveAlerts(props: Props) {
  return props.user.permissions.includes("incident.view") ? <Feed {...props} /> : null;
}
