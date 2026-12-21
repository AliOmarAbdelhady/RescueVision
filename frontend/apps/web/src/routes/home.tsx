import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway } from "@rescuevision/api";
import { Account } from "../features/account/account";
import { lazy, Suspense, useRef, useState } from "react";
import { language } from "@rescuevision/i18n";
import { Bearing, Action, RecoveryBoundary } from "@rescuevision/ui";

import { Iris } from "./iris";
import { Appearance, preferredLanguage, remember } from "./appearance";
import "./appearance.css";
import "./workspace.css";
import "./actions.css";
import "./surfaces.css";

import { Globe2 } from "lucide-react";

const Workspace = lazy(() => import("./workspace"));
const Optics = lazy(() => import("./optics"));
const Citizen = lazy(() => import("../features/citizen/citizen"));

export function Home() {
  const settings = useRef<HTMLDialogElement>(null);
  const [citizen, visit] = useState(false);
  const [cache] = useState(() => new QueryClient());
  const [client] = useState(browserGateway);
  const [locale, setLocale] = useState(() => language(preferredLanguage()));
  const wordmark = <span>{locale.t("brandFirst")}<span className="text-wordmark">{locale.t("brandSecond")}</span></span>;
  function switchLanguage() {
    const next = language(locale.dir === "rtl" ? "en" : "ar");
    document.documentElement.lang = next.locale;
    document.documentElement.dir = next.dir;
    document.title = next.t("appName");
    remember("locale", next.locale);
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
          <div data-lens="tools" className="flex items-center gap-1 text-fg-muted">
            <Action icon={Globe2} variant="secondary" label={locale.t("language")} onPress={switchLanguage} />
            <Appearance locale={locale} panel={settings} switchLanguage={switchLanguage} />
          </div>
        </header>
        <div data-console="" className="grid min-inline-0 gap-6 p-4 wrap-anywhere lg:p-8">
          <div data-scope="" aria-hidden="true" className="hidden justify-items-center gap-6 lg:grid">
            <Iris />
            <div className="font-display text-6xl font-bold uppercase tracking-tight">{wordmark}</div>
          </div>
          <div data-body="" data-citizen={citizen || undefined} className="grid min-inline-0 content-start gap-5">
            <p className="flex items-center gap-2 font-mono text-sm font-medium text-fg-muted before:block before:block-0.5 before:inline-5 before:bg-gold">{locale.t(citizen ? "appName" : "consoleName")}</p>
            {citizen ? <Suspense fallback={<p data-loading="" role="status">{locale.t("loading")}</p>}>
              <Citizen locale={locale} leave={() => { visit(false); }} />
            </Suspense> : <Account citizen={() => { visit(true); }} client={client} locale={locale}>
              {(user, identity) => <RecoveryBoundary key={user.id} locale={locale}>
                <Suspense fallback={<p role="status">{locale.t("loading")}</p>}>
                  <Workspace user={user} client={client} identity={identity} locale={locale} settings={() => { settings.current?.showModal(); }} />
                </Suspense>
              </RecoveryBoundary>}
            </Account>}
          </div>
        </div>
      </RecoveryBoundary>
    </main>
    <RecoveryBoundary locale={locale}><Suspense fallback={null}><Optics /></Suspense></RecoveryBoundary>
    </QueryClientProvider>
  );
}
