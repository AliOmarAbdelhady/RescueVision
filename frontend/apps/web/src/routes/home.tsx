import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway } from "@rescuevision/api";
import { Account } from "../features/account/account";
import { lazy, Suspense, useState } from "react";
import { language } from "@rescuevision/i18n";
import { Action, RecoveryBoundary } from "@rescuevision/ui";

import { Appearance } from "./appearance";
import "./appearance.css";
import { Bell, Globe2, LayoutDashboard, UserRound } from "lucide-react";

const Dashboard = lazy(async () => ({ default: (await import("../features/dashboard/dashboard")).Dashboard }));
const InboxPanel = lazy(async () => ({ default: (await import("../features/inbox/inbox")).InboxPanel }));
const ActiveAlerts = lazy(() => import("../features/incidents/active-alerts"));

export function Home() {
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
        <header className="flex flex-wrap items-center justify-between gap-3 border-be border-border bg-surface/80 px-3 py-3 backdrop-blur-panel sm:px-5 lg:px-8">
          <h1 className="flex items-center gap-2 font-display text-xl sm:gap-3 sm:text-2xl font-bold uppercase tracking-tight">
            <img src="/iris.webp" className="block-8 inline-8 sm:block-10 sm:inline-10" alt="" />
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
          <div data-body="" className="grid min-inline-0 content-start gap-5">
            <p className="flex items-center gap-2 font-mono text-sm font-medium text-fg-muted before:block before:block-0.5 before:inline-5 before:bg-gold">{locale.t("consoleName")}</p>
            <Account client={client} locale={locale}>
              {user => <RecoveryBoundary key={user.id} locale={locale}>
                <nav className="flex flex-wrap gap-2 rounded-lg border border-border bg-surface/80 p-2 backdrop-blur-panel">
                  <a href="#workspace"><LayoutDashboard aria-hidden />{locale.t("consoleName")}</a>
                  <a href="#notifications"><Bell aria-hidden />{locale.t("notifications")}</a>
                  <a href="#profile"><UserRound aria-hidden />{locale.t("edit")}</a>
                </nav>
                <RecoveryBoundary locale={locale}>
                  <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                    <ActiveAlerts client={client} user={user} locale={locale} />
                  </Suspense>
                </RecoveryBoundary>
                <RecoveryBoundary locale={locale}>
                  <div id="notifications">
                    <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                      <InboxPanel client={client} user={user} locale={locale} />
                    </Suspense>
                  </div>
                </RecoveryBoundary>
                <div id="workspace">
                  <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                    <Dashboard client={client} user={user} locale={locale} />
                  </Suspense>
                </div>
              </RecoveryBoundary>}
            </Account>
          </div>
        </div>
      </RecoveryBoundary>
    </main>
    </QueryClientProvider>
  );
}
