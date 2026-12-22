import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway, demoCrew, demoDesk, servedRoot } from "@rescuevision/api";
import { Account } from "../features/account/account";
import { lazy, Suspense, useRef, useState } from "react";
import { Skeleton, RecoveryBoundary } from "@rescuevision/ui";

import { Iris } from "./iris";
import { Masthead, useLanguage, Wordmark } from "./masthead";
import { DemoBar } from "../features/tour/demo-bar";
import "./appearance.css";
import "./workspace.css";
import "./actions.css";
import "./surfaces.css";

const Workspace = lazy(() => import("./workspace"));
const Optics = lazy(() => import("./optics"));
const People = lazy(() => import("../features/tour/people").then(({ People }) => ({ default: People })));
const Citizen = lazy(() => import("../features/citizen/citizen"));

export function Home() {
  const settings = useRef<HTMLDialogElement>(null);
  const [demo] = useState(() => servedRoot() !== "");
  const [citizen, visit] = useState(() => demo && window.location.hash === "#citizen");
  const [cache] = useState(() => new QueryClient());
  const [client] = useState(browserGateway);
  const [locale, switchLanguage] = useLanguage();
  const entryPending = demo ? <Skeleton shape="people" label={locale.t("loading")} hint={locale.t("demoReset")}
    groups={[demoDesk, demoCrew].map(group => group.map(person => ({
      title: locale.t(`demo.${person}`), detail: locale.t(`demoTry.${person}`),
    })))} /> : undefined;
  return (
    <QueryClientProvider client={cache}>
    <main className="min-block-dvh text-fg">
      <RecoveryBoundary locale={locale}>
        {demo && <DemoBar locale={locale} />}
        <Masthead locale={locale} switchLanguage={switchLanguage} settings={settings} />
        <div data-console="" className="grid min-inline-0 gap-6 p-4 wrap-anywhere lg:p-8">
          <div data-scope="" aria-hidden="true" className="hidden justify-items-center gap-6 lg:grid">
            <Iris />
            <div className="font-display text-6xl font-bold uppercase tracking-tight"><Wordmark locale={locale} /></div>
          </div>
          <div data-body="" data-citizen={citizen || undefined} className="grid min-inline-0 content-start gap-5">
            <p className="flex items-center gap-2 font-mono text-sm font-medium text-fg-muted before:block before:block-0.5 before:inline-5 before:bg-gold">{locale.t(citizen ? "appName" : "consoleName")}</p>
            {citizen ? <Suspense fallback={<Skeleton shape={demo ? "citizenDemo" : "citizen"} hint={locale.t("demoCitizenHint")} label={locale.t("loading")} />}>
              <Citizen demo={demo} locale={locale} leave={() => { visit(false); }} />
            </Suspense> : <Account entryPending={entryPending} entry={demo ? <Suspense fallback={entryPending}><People locale={locale} /></Suspense> : undefined} citizen={() => { visit(true); }} client={client} locale={locale}>
              {(user, identity) => <RecoveryBoundary key={user.id} locale={locale}>
                <Suspense fallback={<Skeleton shape="dashboard" label={locale.t("loading")} />}>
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
