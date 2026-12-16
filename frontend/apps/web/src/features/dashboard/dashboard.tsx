import { useState } from "react";
import { ApiError, directory, InvalidPreset, teams, usePreset, type Gateway, type Layout, type Profile, type Widget } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { RecoveryBoundary } from "@rescuevision/ui";
import { describe } from "../common";
import { Administration, Agencies, Audit } from "../admin/administration";
import { People } from "../admin/people";
import { TeamsPanel, VehiclesPanel } from "../admin/resources";
import { Incidents } from "../incidents/incidents";
import { MapPlacement, MapSlot } from "../map/slot";

type Locale = ReturnType<typeof language>;
type Key = Widget["key"];
interface Props { client: Gateway; user: Profile; locale: Locale }

// Widget registry (W12). A widget the user lacks the permission for is skipped; hiding is
// presentation only, because the server authorizes every call the widget makes.
const needs: Record<Key, string> = {
  agencies: "agency.manage", audit_log: "agency.manage", users: "user.manage", teams: "team.manage",
  dispatch: "incident.view", incident_map: "incident.view", my_missions: "mission.update_status",
  assessments: "assessment.review",
};
const titles = {
  agencies: "agencies", audit_log: "audit", users: "users", teams: "teams", dispatch: "incidents",
  incident_map: "incidentMap", my_missions: "myMissions", assessments: "assessments",
} as const satisfies Record<Key, Parameters<Locale["t"]>[0]>;
// Not on the web console yet: my missions lives in the field app and damage assessments have
// no screen yet. They say so rather than show stand-in data.
const unavailable: Partial<Record<Key, "widgetLater" | "widgetMobile">> =
  { my_missions: "widgetMobile", assessments: "widgetLater" };
// The incidents feature carries its own heading.
const headed: readonly Key[] = ["dispatch"];
const columns: Record<number, string> = {
  1: "grid min-inline-0 gap-4", 2: "grid min-inline-0 gap-4 lg:grid-cols-2", 3: "grid min-inline-0 gap-4 lg:grid-cols-3",
};

function Body({ name, client, user, locale, layers }: Props & { name: Key; layers: Layout["layers"] }) {
  const [api] = useState(() => directory(client, user));
  const [resources] = useState(() => teams(client, user));
  const props = { user, locale, api };
  const note = unavailable[name];
  if (note) return <p role="status">{locale.t(note)}</p>;
  switch (name) {
    case "agencies": return <Agencies {...props} />;
    case "audit_log": return <Audit {...props} />;
    case "users": return <People {...props} />;
    case "teams": return <>
      <TeamsPanel user={user} locale={locale} api={resources} />
      <VehiclesPanel user={user} locale={locale} api={resources} />
    </>;
    case "incident_map": return <MapSlot locale={locale} layers={layers} />;
    default: return <Incidents client={client} user={user} locale={locale} />;
  }
}

export function Dashboard({ client, user, locale }: Props) {
  const { t } = locale;
  const query = usePreset(client, { channel: "web", actor: user.id, agency: user.agency?.id });
  if (query.isPending) return <p role="status">{t("loading")}</p>;
  if (query.error) {
    const message = query.error instanceof InvalidPreset ? t("presetInvalid") : describe(locale, query.error).message;
    const denied = query.error instanceof ApiError && query.error.status === 401;
    // The fixed console keeps incidents and administration reachable when the layout is missing or invalid.
    return <>
      <p role="alert">{message}</p>
      {!denied && <>
        <Incidents client={client} user={user} locale={locale} />
        <Administration client={client} user={user} locale={locale} />
      </>}
    </>;
  }
  const { layout } = query.data;
  const shown = layout.widgets.filter(widget => user.permissions.includes(needs[widget.key]));
  const rows = [...new Set(shown.map(widget => widget.row))];
  return <MapPlacement><div className="grid min-inline-0 gap-6 border-bs-4 border-agency pbs-4" data-agency={layout.accent}>
    {user.permissions.includes("incident.view") && !shown.some(widget => widget.key === "dispatch") &&
      <RecoveryBoundary locale={locale}>
        <Incidents client={client} user={user} locale={locale} />
      </RecoveryBoundary>}
    {shown.length === 0 && <p role="status">{t("noWidgets")}</p>}
    {rows.map(row => {
      const cells = shown.filter(widget => widget.row === row);
      return <div key={row} className={columns[cells.length] ?? columns[3]}>
        {cells.map(widget => <section key={widget.key} className="grid min-inline-0 gap-3" aria-label={t(titles[widget.key])}>
          {!headed.includes(widget.key) && <h2 className="text-2xl font-semibold">{t(titles[widget.key])}</h2>}
          <RecoveryBoundary locale={locale}>
            <Body name={widget.key} client={client} user={user} locale={locale} layers={layout.layers} />
          </RecoveryBoundary>
        </section>)}
      </div>;
    })}
    <RecoveryBoundary locale={locale}>
      <Administration supplemental client={client} user={user} locale={locale} />
    </RecoveryBoundary>
  </div></MapPlacement>;
}
