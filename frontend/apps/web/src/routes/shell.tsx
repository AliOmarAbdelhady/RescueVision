import type { ReactNode } from "react";
import { Bell, Building2, ClipboardList, History, LayoutDashboard, ListChecks, LogOut, Map as MapIcon, MapPinned, Settings2, Siren, SlidersHorizontal, UserRound, Users, UsersRound } from "lucide-react";
import type { Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Bearing, Bone, Slab } from "@rescuevision/ui";
import { roleLabel } from "../features/common";
import { DashboardGhost } from "../features/dashboard/ghost";
import { Known } from "../features/ghosts";
import { AlertStripGhost } from "../features/incidents/active-strip";
import { incidentSearch } from "../features/incidents/search";

type Locale = ReturnType<typeof language>;

export function Rail({ locale, view, settings, children }: { locale: Locale; view: boolean; settings?: () => void; children: ReactNode }) {
  const { t } = locale;
  return <nav data-lens="rail" inert={!settings} aria-label={t("consoleName")} className="flex flex-wrap gap-1 rounded-xl border border-border bg-glass p-2 backdrop-blur-panel">
    <strong>{t("operationsGroup")}</strong>
    <a href="#workspace"><LayoutDashboard aria-hidden />{t("consoleName")}</a>
    {view && <a data-jump="" href="#incidents"><MapPinned aria-hidden />{t("incidents")}</a>}
    <a data-jump="" href="#incident_map"><MapIcon aria-hidden />{t("incidentMap")}</a>
    <a data-jump="" href="#live_map"><MapIcon aria-hidden />{t("incidentMap")}</a>
    <a data-jump="" href="#missions"><ListChecks aria-hidden />{t("missions")}</a>
    <a data-jump="" href="#cases"><ClipboardList aria-hidden />{t("cases")}</a>
    <a data-jump="" href="#sos"><Siren aria-hidden />{t("sosAlerts")}</a>
    <a data-jump="" href="#agencies"><Building2 aria-hidden />{t("agencies")}</a>
    <a data-jump="" href="#users"><Users aria-hidden />{t("users")}</a>
    <a data-jump="" href="#teams"><UsersRound aria-hidden />{t("teams")}</a>
    <a data-jump="" href="#audit_log"><History aria-hidden />{t("audit")}</a>
    <a data-jump="" href="#administration"><SlidersHorizontal aria-hidden />{t("administration")}</a>
    <strong>{t("account")}</strong>
    <a href="#notifications"><Bell aria-hidden />{t("notifications")}</a>
    <a href="#profile"><UserRound aria-hidden />{t("edit")}</a>
    <button type="button" aria-haspopup="dialog" onClick={settings}><Settings2 aria-hidden />{t("deskSettings")}</button>
    {children}
  </nav>;
}

export function Greeting({ place, name, role }: { place: ReactNode; name: ReactNode; role: ReactNode }) {
  return <div data-greeting="" className="flex min-inline-0 flex-wrap items-center justify-between gap-2">
    <span className="flex min-inline-0 items-center gap-3 text-xl font-semibold tracking-tight">
      <Building2 aria-hidden className="block-5 inline-5 shrink-0 text-gold" /><bdi>{place}</bdi>
    </span>
    <div className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
      <bdi>{name}</bdi><span className="border-s-2 border-gold ps-3 font-medium text-fg">{role}</span>
    </div>
  </div>;
}

// Read at the start, before the router's own search is needed.
export function opensIncident() {
  const id = new URLSearchParams(window.location.search).get("incident") ?? undefined;
  return incidentSearch({ incident: id }).incident !== undefined;
}

function Content({ locale, user, children }: { locale: Locale; user?: Profile; children: ReactNode }) {
  const known = user && { place: user.agency?.name ?? locale.t("consoleName"), name: user.full_name, role: roleLabel(locale.t, user.role_code) };
  return <>
    <Rail locale={locale} view={!user || user.permissions.includes("incident.view")}>{children}</Rail>
    <Greeting {...known ?? { place: <Bone size="lg" />, name: <Bone size="md" />, role: <Bone size="sm" /> }} />
    {(!user || user.permissions.includes("incident.view")) && <AlertStripGhost locale={locale} />}
    <div id="workspace"><DashboardGhost locale={locale} user={user} incident={opensIncident()} /></div>
  </>;
}

// The console before its code: the person is known, so the name and the menu are real.
export function WorkspaceGhost({ user, locale, identity }: { user: Profile; locale: Locale; identity: ReactNode }) {
  return <Content user={user} locale={locale}>{identity}</Content>;
}

// The console before the server has said who this is.
export function SessionGhost({ locale }: { locale: Locale }) {
  return <Content locale={locale}>
    <div data-identity="" aria-hidden className="flex min-inline-0 flex-wrap items-center gap-x-4 gap-y-2">
      <Bearing /><Slab className="block-10 inline-10 shrink-0 rounded-full" />
      <div className="me-auto grid min-inline-0 gap-1">
        <span className="text-sm font-semibold"><Bone size="md" /></span>
        <bdi className="text-xl font-semibold tracking-tight"><Bone size="md" /></bdi>
      </div>
      <p className="text-sm"><Bone size="md" /></p>
      <Known icon={LogOut} label={locale.t("logout")} />
    </div>
  </Content>;
}
