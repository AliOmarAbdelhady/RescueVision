import { lazy, Suspense, type ReactNode } from "react";
import type { Profile, Gateway } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Skeleton, RecoveryBoundary } from "@rescuevision/ui";
import { roleLabel } from "../features/common";
import { UploadsProvider } from "../features/ingest/tray";
import { Bell, Building2, ClipboardList, Settings2, History, LayoutDashboard, ListChecks, Map as MapIcon, MapPinned, Siren, SlidersHorizontal, UserRound, Users, UsersRound } from "lucide-react";

const Optics = lazy(() => import("./optics"));
const Dashboard = lazy(async () => ({ default: (await import("../features/dashboard/dashboard")).Dashboard }));
const InboxPanel = lazy(async () => ({ default: (await import("../features/inbox/inbox")).InboxPanel }));
const ActiveAlerts = lazy(() => import("../features/incidents/active-alerts"));

export default function Workspace({ user, identity, client, locale, settings }: {
  user: Profile; identity: ReactNode; client: Gateway; locale: ReturnType<typeof language>; settings: () => void;
}) {
  return <UploadsProvider locale={locale}>
    <nav data-lens="rail" aria-label={locale.t("consoleName")} className="flex flex-wrap gap-1 rounded-xl border border-border bg-glass p-2 backdrop-blur-panel">
      <strong>{locale.t("operationsGroup")}</strong>
      <a href="#workspace"><LayoutDashboard aria-hidden />{locale.t("consoleName")}</a>
      {user.permissions.includes("incident.view") && <a data-jump="" href="#incidents"><MapPinned aria-hidden />{locale.t("incidents")}</a>}
      <a data-jump="" href="#incident_map"><MapIcon aria-hidden />{locale.t("incidentMap")}</a>
      <a data-jump="" href="#live_map"><MapIcon aria-hidden />{locale.t("incidentMap")}</a>
      <a data-jump="" href="#missions"><ListChecks aria-hidden />{locale.t("missions")}</a>
      <a data-jump="" href="#cases"><ClipboardList aria-hidden />{locale.t("cases")}</a>
      <a data-jump="" href="#sos"><Siren aria-hidden />{locale.t("sosAlerts")}</a>
      <a data-jump="" href="#agencies"><Building2 aria-hidden />{locale.t("agencies")}</a>
      <a data-jump="" href="#users"><Users aria-hidden />{locale.t("users")}</a>
      <a data-jump="" href="#teams"><UsersRound aria-hidden />{locale.t("teams")}</a>
      <a data-jump="" href="#audit_log"><History aria-hidden />{locale.t("audit")}</a>
      <a data-jump="" href="#administration"><SlidersHorizontal aria-hidden />{locale.t("administration")}</a>
      <strong>{locale.t("account")}</strong>
      <a href="#notifications"><Bell aria-hidden />{locale.t("notifications")}</a>
      <a href="#profile"><UserRound aria-hidden />{locale.t("edit")}</a>
      <button type="button" aria-haspopup="dialog" onClick={settings}><Settings2 aria-hidden />{locale.t("deskSettings")}</button>
      {identity}
    </nav>
    <div data-greeting="" className="flex min-inline-0 flex-wrap items-center justify-between gap-2">
      <span className="flex min-inline-0 items-center gap-3 text-xl font-semibold tracking-tight">
        <Building2 aria-hidden className="block-5 inline-5 shrink-0 text-gold" />
        <bdi>{user.agency?.name ?? locale.t("consoleName")}</bdi>
      </span>
      <div className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
        <bdi>{user.full_name}</bdi>
        <span className="border-s-2 border-gold ps-3 font-medium text-fg">{roleLabel(locale.t, user.role_code)}</span>
      </div>
    </div>
    <RecoveryBoundary locale={locale}>
      <Suspense fallback={<Skeleton shape="line" label={locale.t("loading")} />}>
        <ActiveAlerts client={client} user={user} locale={locale} />
      </Suspense>
    </RecoveryBoundary>
    <div id="workspace" tabIndex={-1}>
      <Suspense fallback={<Skeleton shape="dashboard" label={locale.t("loading")} />}>
        <Dashboard client={client} user={user} locale={locale} inbox={
          <RecoveryBoundary locale={locale}>
            <div id="notifications" tabIndex={-1}>
              <Suspense fallback={<Skeleton shape="rows" label={locale.t("loading")} />}>
                <InboxPanel client={client} user={user} locale={locale} />
              </Suspense>
            </div>
          </RecoveryBoundary>
        } />
      </Suspense>
    </div>
    <RecoveryBoundary locale={locale}><Suspense fallback={null}><Optics rail /></Suspense></RecoveryBoundary>
  </UploadsProvider>;
}
