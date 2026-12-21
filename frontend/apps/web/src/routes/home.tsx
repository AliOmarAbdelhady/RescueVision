import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway } from "@rescuevision/api";
import { roleLabel } from "../features/common";
import { Account } from "../features/account/account";
import { UploadsProvider } from "../features/ingest/tray";
import { lazy, Suspense, useState } from "react";
import { language } from "@rescuevision/i18n";
import { Bearing, Action, RecoveryBoundary } from "@rescuevision/ui";

import { Appearance } from "./appearance";
import "./appearance.css";
import "./workspace.css";
import { Bell, Building2, ClipboardList, Globe2, History, LayoutDashboard, ListChecks, Map as MapIcon, MapPinned, Siren, SlidersHorizontal, UserRound, Users, UsersRound } from "lucide-react";

const Citizen = lazy(() => import("../features/citizen/citizen"));
const Dashboard = lazy(async () => ({ default: (await import("../features/dashboard/dashboard")).Dashboard }));
const InboxPanel = lazy(async () => ({ default: (await import("../features/inbox/inbox")).InboxPanel }));
const ActiveAlerts = lazy(() => import("../features/incidents/active-alerts"));

export function Home() {
  const [citizen, visit] = useState(false);
  const [cache] = useState(() => new QueryClient());
  const [client] = useState(browserGateway);
  const [locale, setLocale] = useState(() => language(navigator.language));
  const wordmark = <span>{locale.t("brandFirst")}<span className="text-wordmark">{locale.t("brandSecond")}</span></span>;
  function switchLanguage() {
    const next = language(locale.dir === "rtl" ? "en" : "ar");
    document.documentElement.lang = next.locale;
    document.documentElement.dir = next.dir;
    document.title = next.t("appName");
    setLocale(next);
  }
  return (
    <QueryClientProvider client={cache}>
    <main className="min-block-dvh text-fg">
      <RecoveryBoundary locale={locale}>
        <header className="relative flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-5 lg:px-8">
          <h1 className="flex items-center gap-2 font-display text-xl sm:gap-3 sm:text-2xl font-bold uppercase tracking-tight">
            <span data-mark="" className="relative grid block-8 inline-8 shrink-0 place-items-center sm:block-10 sm:inline-10">
              <Bearing />
              <img src="/iris.webp" className="block-full inline-full" alt="" />
            </span>
            {wordmark}
          </h1>
          <div className="flex items-center gap-1 text-fg-muted">
            <Globe2 aria-hidden className="hidden block-4 inline-4 sm:block" />
            <Action variant="secondary" label={locale.t("language")} onPress={switchLanguage} />
            <Appearance locale={locale} />
          </div>
        </header>
        <div data-console="" className="grid min-inline-0 gap-6 p-4 wrap-anywhere lg:p-8">
          <div data-scope="" aria-hidden="true" className="hidden justify-items-center gap-6 lg:grid">
            <div className="relative grid block-scope inline-scope place-items-center rounded-full border border-accent/30 bg-surface/35 backdrop-blur-sm">
              <img src="/iris.webp" className="block-52 inline-52" alt="" />
            </div>
            <div className="font-display text-6xl font-bold uppercase tracking-tight">{wordmark}</div>
          </div>
          <div data-body="" data-citizen={citizen || undefined} className="grid min-inline-0 content-start gap-5">
            <p className="flex items-center gap-2 font-mono text-sm font-medium text-fg-muted before:block before:block-0.5 before:inline-5 before:bg-gold">{locale.t(citizen ? "appName" : "consoleName")}</p>
            {citizen ? <Suspense fallback={<p data-loading="" role="status">{locale.t("loading")}</p>}>
              <Citizen locale={locale} leave={() => { visit(false); }} />
            </Suspense> : <Account citizen={() => { visit(true); }} client={client} locale={locale}>
              {(user, identity) => <RecoveryBoundary key={user.id} locale={locale}>
                <UploadsProvider locale={locale}>
                <nav aria-label={locale.t("consoleName")} className="flex flex-wrap gap-1 rounded-xl border border-border bg-glass p-2 backdrop-blur-panel">
                  <strong>{locale.t("operationsGroup")}</strong>
                  <a href="#workspace"><LayoutDashboard aria-hidden />{locale.t("consoleName")}</a>
                  {user.permissions.includes("incident.view") && <a data-jump="" href="#incidents"><MapPinned aria-hidden />{locale.t("incidents")}</a>}
                  <a data-jump="" href="#incident_map"><MapIcon aria-hidden />{locale.t("incidentMap")}</a>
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
                  {identity}
                </nav>
                <div data-greeting="" className="flex min-inline-0 flex-wrap items-center justify-between gap-2">
                  <bdi className="text-2xl font-semibold tracking-tight">{user.full_name}</bdi>
                  <div className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
                    {user.agency && <bdi>{user.agency.name}</bdi>}
                    <span className="border-s-2 border-gold ps-3 font-medium text-fg">{roleLabel(locale.t, user.role_code)}</span>
                  </div>
                </div>
                <RecoveryBoundary locale={locale}>
                  <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                    <ActiveAlerts client={client} user={user} locale={locale} />
                  </Suspense>
                </RecoveryBoundary>
                <div id="workspace" tabIndex={-1}>
                  <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                    <Dashboard client={client} user={user} locale={locale} inbox={
                      <RecoveryBoundary locale={locale}>
                        <div id="notifications" tabIndex={-1}>
                          <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                            <InboxPanel client={client} user={user} locale={locale} />
                          </Suspense>
                        </div>
                      </RecoveryBoundary>
                    } />
                  </Suspense>
                </div>
                </UploadsProvider>
              </RecoveryBoundary>}
            </Account>}
          </div>
        </div>
      </RecoveryBoundary>
    </main>
    </QueryClientProvider>
  );
}
