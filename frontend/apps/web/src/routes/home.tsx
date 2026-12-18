import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway } from "@rescuevision/api";
import { InboxPanel } from "../features/inbox/inbox";
import { Dashboard } from "../features/dashboard/dashboard";
import { Account } from "../features/account/account";
import { lazy, Suspense, useState } from "react";
import { language } from "@rescuevision/i18n";
import { Action, RecoveryBoundary } from "@rescuevision/ui";

import { Bell, Globe2, LayoutDashboard, UserRound } from "lucide-react";

const ActiveAlerts = lazy(() => import("../features/incidents/active-alerts"));

export function Home() {
  const [cache] = useState(() => new QueryClient());
  const [client] = useState(browserGateway);
  const [locale, setLocale] = useState(() => language(navigator.language));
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
        <header className="flex flex-wrap items-center justify-between gap-3 border-be border-border bg-surface/80 px-5 py-3 backdrop-blur-panel lg:px-8">
          <h1 className="flex items-center gap-3 font-display text-2xl font-bold uppercase tracking-tight">
            <img src="/iris.png" className="block-10 inline-10" alt="" />
            {locale.t("appName")}
          </h1>
          <div className="flex items-center gap-2 text-fg-muted">
            <Globe2 aria-hidden className="block-4 inline-4" />
            <Action variant="secondary" label={locale.t("language")} onPress={switchLanguage} />
          </div>
        </header>
        <div data-console="" className="grid min-inline-0 gap-6 p-4 wrap-anywhere lg:p-8">
          <div data-scope="" aria-hidden="true" className="hidden justify-items-center gap-6 lg:grid">
            <div className="relative grid block-scope inline-scope place-items-center rounded-full border border-accent/30">
              <img src="/iris.png" className="block-52 inline-52" alt="" />
            </div>
            <div className="font-display text-6xl font-bold uppercase tracking-tight">{locale.t("appName")}</div>
          </div>
          <div data-body="" className="grid min-inline-0 content-start gap-5">
          <p className="font-mono text-sm font-medium text-accent">{locale.t("consoleName")}</p>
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
                <div id="notifications"><InboxPanel client={client} user={user} locale={locale} /></div>
              </RecoveryBoundary>
              <div id="workspace"><Dashboard client={client} user={user} locale={locale} /></div>
            </RecoveryBoundary>}
          </Account>
          </div>
        </div>
      </RecoveryBoundary>
    </main>
    </QueryClientProvider>
  );
}
