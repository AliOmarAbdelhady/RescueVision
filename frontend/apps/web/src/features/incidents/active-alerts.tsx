import { BellRing } from "lucide-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { ApiError, useActiveAlerts, type Gateway, type Profile } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { Results } from "../common";
import { incidentSearch } from "./search";
import type { Locale } from "./manage";

interface Props { client: Gateway; user: Profile; locale: Locale }

function Feed({ client, user, locale }: Props) {
  const query = useActiveAlerts(client, { actor: user.id, agency: user.agency?.id, channel: "web" });
  const { t } = locale;
  const navigate = useNavigate();
  const { incident: selected } = useSearch({ strict: false, select: incidentSearch });
  const [expanded, expand] = useState(false);
  const [failed, fail] = useState(false);
  const denied = query.error instanceof ApiError && [401, 403, 404].includes(query.error.status);
  const rows = !denied && query.isFetchedAfterMount ? query.data?.pages.flatMap(page => page.items) : undefined;
  const first = rows?.[0];
  function open(incident: string) {
    fail(false);
    navigate({ to: "/", search: { incident } }).then(() => { expand(false); }).catch(() => { fail(true); });
  }
  if (!first) return <section data-feed="" className="flex min-inline-0 flex-wrap items-center gap-3 rounded-xl border border-border bg-glass px-4 py-2" aria-label={t("alertActive")}>
    <h2 className="flex items-center gap-2 font-semibold"><BellRing aria-hidden className="block-5 inline-5 text-gold" />{t("alertActive")}</h2>
    <Results query={query} locale={locale} empty={query.isFetchedAfterMount}>
      <p role="status">{t("loading")}</p>
    </Results>
  </section>;
  // Inside detail the incident stream owns the sticky warning. Do not cover its keyboard controls.
  return <aside aria-label={t("alertActive")} className={selected
    ? "grid min-inline-0 gap-2 border-s-4 border-severity-critical bg-surface p-3 shadow-panel"
    : "sticky inset-bs-0 z-20 grid min-inline-0 gap-2 border-s-4 border-severity-critical bg-surface p-3 shadow-panel"}>
    <div className="flex flex-wrap items-center gap-2">
      <p role="alert" className="line-clamp-2 min-inline-0 flex-1 wrap-anywhere font-semibold text-severity-critical">
        {t("alertActive")} · <bdi>{first.incident_name}</bdi> · <bdi>{first.title}</bdi>
      </p>
      {query.error && <strong>{t("stale")}</strong>}
      <Action expanded={expanded} label={t(expanded ? "back" : "reviewActiveAlerts")} variant="secondary" onPress={() => { expand(!expanded); }} />
    </div>
    {expanded && <div className="max-block-64 overflow-y-auto overscroll-contain p-2">
      {failed && <p role="alert">{t("errors.unknown")}</p>}
      <Results query={query} locale={locale}>
        <ul className="grid gap-3">
          {rows.map(row => <li key={row.id} className="grid gap-2 border-bs border-border pbs-3">
            <strong className="min-inline-0 wrap-anywhere"><bdi>{row.incident_name}</bdi> · <bdi>{row.title}</bdi></strong>
            <p>{t("severity")} {row.severity.toLocaleString(locale.locale)} · <time dateTime={row.triggered_at}>{new Date(row.triggered_at).toLocaleString(locale.locale)}</time></p>
            <Action label={t("openIncident")} disabled={!query.isSuccess || query.fetchStatus !== "idle"} variant="secondary" onPress={() => { open(row.incident_id); }} />
          </li>)}
        </ul>
      </Results>
    </div>}
  </aside>;
}

export default function ActiveAlerts(props: Props) {
  return props.user.permissions.includes("incident.view") ? <Feed {...props} /> : null;
}
