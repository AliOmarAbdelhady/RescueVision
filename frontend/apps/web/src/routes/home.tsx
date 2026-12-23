import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway, servedRoot } from "@rescuevision/api";
import { Account } from "../features/account/account";
import { lazy, Suspense, useRef, useState } from "react";
import { RecoveryBoundary } from "@rescuevision/ui";

import { wasSigned } from "../features/signed";
import { Iris } from "./iris";
import { Masthead, useLanguage, Wordmark } from "./masthead";
import { DemoBar } from "../features/tour/demo-bar";
import "./appearance.css";
import "./workspace.css";
import "./actions.css";
import "./surfaces.css";

// The console's placeholder is a small file of its own, so the sign-in page stays light. When somebody was
// signed in here before, it is fetched together with this file and is ready before the server answers.
const shell = () => import("./shell");
const SessionGhost = lazy(async () => ({ default: (await shell()).SessionGhost }));
const WorkspaceGhost = lazy(async () => ({ default: (await shell()).WorkspaceGhost }));
if (wasSigned()) shell().catch((error: unknown) => { console.warn(error); });
const workspace = () => import("./workspace");
const Workspace = lazy(workspace);
const prepare = () => { workspace().catch((error: unknown) => { console.warn(error); }); };
const Optics = lazy(() => import("./optics"));
const PeopleGhost = lazy(async () => ({ default: (await import("../features/tour/cards")).PeopleGhost }));
const People = lazy(() => import("../features/tour/people").then(({ People }) => ({ default: People })));
const CitizenGhost = lazy(async () => ({ default: (await import("../features/citizen/ghost")).CitizenGhost }));
const Citizen = lazy(() => import("../features/citizen/citizen"));

export function Home() {
  const settings = useRef<HTMLDialogElement>(null);
  const [demo] = useState(() => servedRoot() !== "");
  const [citizen, visit] = useState(() => demo && window.location.hash === "#citizen");
  const [cache] = useState(() => new QueryClient());
  const [client] = useState(browserGateway);
  const [locale, switchLanguage] = useLanguage();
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
            {citizen ? <Suspense fallback={<Suspense fallback={null}><CitizenGhost demo={demo} locale={locale} /></Suspense>}>
              <Citizen demo={demo} locale={locale} leave={() => { visit(false); }} />
            </Suspense> : <Account prepare={prepare} waiting={<Suspense fallback={null}><SessionGhost locale={locale} /></Suspense>} entry={demo ? <Suspense fallback={<Suspense fallback={null}><PeopleGhost locale={locale} /></Suspense>}><People locale={locale} /></Suspense> : undefined} citizen={() => { visit(true); }} client={client} locale={locale}>
              {(user, identity) => <RecoveryBoundary key={user.id} locale={locale}>
                <Suspense fallback={<Suspense fallback={null}><WorkspaceGhost user={user} identity={identity} locale={locale} /></Suspense>}>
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
