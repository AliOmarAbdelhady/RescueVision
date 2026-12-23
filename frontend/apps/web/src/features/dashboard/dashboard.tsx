import { lazy, Suspense, type ReactNode } from "react";
import { useSearch } from "@tanstack/react-router";
import { ApiError, InvalidPreset, usePreset, type Gateway, type Layout, type Profile, type Widget } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Skeleton, Bearing, RecoveryBoundary } from "@rescuevision/ui";
import { Operations } from "./operations";
import { DashboardGhost } from "./ghost";
import { AdminFrame, panelsOf } from "../admin/frame";
import { DirectoryGhost } from "../admin/ghosts";
import { incidentSearch } from "../incidents/search";
import { describe } from "../common";
import { Incidents } from "../incidents/incidents";
import { MapPlacement, MapSlot } from "../map/slot";

type Locale = ReturnType<typeof language>;
type Key = Widget["key"];
interface Props { client: Gateway; user: Profile; locale: Locale }

const DirectoryWidget = lazy(() => import("../admin/widget"));
const Menu = lazy(async () => ({ default: (await import("../admin/administration")).Administration }));

function Administration(props: Props & { supplemental?: boolean }) {
  const panels = panelsOf(props.user, Boolean(props.supplemental));
  return panels.length ? <Suspense fallback={<AdminFrame locale={props.locale} panels={panels} select={() => undefined} />}>
    <Menu {...props} />
  </Suspense> : null;
}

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
// Assessments require the separately authorized incident workspace.
const unavailable: Partial<Record<Key, "widgetLater" | "widgetMobile">> =
  { my_missions: "widgetMobile", assessments: "widgetLater" };
// The incidents feature carries its own heading.
const headed: readonly Key[] = ["dispatch"];
const columns: Record<number, string> = {
  1: "grid min-inline-0 items-start gap-6", 2: "grid min-inline-0 items-start gap-6 lg:grid-cols-2", 3: "grid min-inline-0 items-start gap-6 xl:grid-cols-3",
};

function Body({ name, client, user, locale, layers }: Props & { name: Key; layers: Layout["layers"] }) {
  if (name === "assessments" && user.permissions.includes("incident.view")) return <p>{locale.t("assessmentHint")}</p>;
  const note = unavailable[name];
  if (note) return <p role="status">{locale.t(note)}</p>;
  switch (name) {
    case "agencies":
    case "audit_log":
    case "users":
    case "teams": return <Suspense fallback={<Skeleton label={locale.t("loading")}><DirectoryGhost name={name} locale={locale} user={user} /></Skeleton>}>
      <DirectoryWidget name={name} client={client} user={user} locale={locale} />
    </Suspense>;
    case "incident_map": return <MapSlot locale={locale} layers={layers} />;
    default: return <Incidents client={client} user={user} locale={locale} />;
  }
}

export function Dashboard({ client, user, locale, inbox }: Props & { inbox?: ReactNode }) {
  const { t } = locale;
  const selection = useSearch({ strict: false, select: incidentSearch });
  const query = usePreset(client, { channel: "web", actor: user.id, agency: user.agency?.id });
  if (query.isPending) return query.isFetching ? <DashboardGhost locale={locale} user={user} incident={selection.incident !== undefined} /> : null;
  if (query.error) {
    const message = query.error instanceof InvalidPreset ? t("presetInvalid") : describe(locale, query.error).message;
    const denied = query.error instanceof ApiError && query.error.status === 401;
    // The fixed console keeps incidents and administration reachable when the layout is missing or invalid.
    return <>
      <p role="alert">{message}</p>
      {!denied && <>
        <Incidents client={client} user={user} locale={locale} />
        <RecoveryBoundary locale={locale}>
          <Administration client={client} user={user} locale={locale} />
        </RecoveryBoundary>
      </>}
      {inbox}
    </>;
  }
  const { layout } = query.data;
  const shown = layout.widgets.filter(widget => user.permissions.includes(needs[widget.key]));
  const enabled = user.permissions.includes("incident.view");
  function widgets(items: Widget[]) {
    const rows = [...new Set(items.map(widget => widget.row))];
    return rows.map(row => {
      const cells = items.filter(widget => widget.row === row);
      return <div key={row} className={columns[cells.length] ?? columns[3]}>
        {cells.map(widget => <section key={widget.key} id={widget.key} tabIndex={-1} data-widget={widget.key} className="@container grid min-inline-0 content-start gap-4 wrap-anywhere" aria-label={t(titles[widget.key])}>
          {widget.key !== "dispatch" && widget.key !== "incident_map" && <Bearing />}
          {!headed.includes(widget.key) && <h2 className="text-xl font-semibold tracking-tight">{t(titles[widget.key])}</h2>}
          <RecoveryBoundary locale={locale}>
            <Body name={widget.key} client={client} user={user} locale={locale} layers={layout.layers} />
          </RecoveryBoundary>
        </section>)}
      </div>;
    });
  }
  return <MapPlacement><div className="grid min-inline-0 gap-4" data-agency={layout.accent}>
    {enabled ? <Operations client={client} user={user} locale={locale} inbox={inbox}>
      {!shown.some(widget => widget.key === "dispatch") && <RecoveryBoundary locale={locale}>
        <Incidents client={client} user={user} locale={locale} />
      </RecoveryBoundary>}
      {widgets(shown.filter(widget => widget.key === "dispatch" || widget.key === "incident_map"))}
    </Operations> : inbox}
    {shown.length === 0 && <p role="status">{t("noWidgets")}</p>}
    {widgets(shown.filter(widget => widget.key !== "dispatch" && widget.key !== "incident_map"))}
    <RecoveryBoundary locale={locale}>
      <Administration supplemental client={client} user={user} locale={locale} />
    </RecoveryBoundary>
  </div></MapPlacement>;
}
