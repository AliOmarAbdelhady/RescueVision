import { lazy, Suspense, type ReactNode } from "react";
import type { Profile, Gateway } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Skeleton, RecoveryBoundary } from "@rescuevision/ui";
import { roleLabel } from "../features/common";
import { UploadsProvider } from "../features/ingest/tray";
import { DashboardGhost } from "../features/dashboard/ghost";
import { InboxGhost } from "../features/inbox/ghost";
import { AlertStripGhost } from "../features/incidents/active-strip";
import { Greeting, opensIncident, Rail } from "./shell";

const Optics = lazy(() => import("./optics"));
const Dashboard = lazy(async () => ({ default: (await import("../features/dashboard/dashboard")).Dashboard }));
const InboxPanel = lazy(async () => ({ default: (await import("../features/inbox/inbox")).InboxPanel }));
const ActiveAlerts = lazy(() => import("../features/incidents/active-alerts"));

export default function Workspace({ user, identity, client, locale, settings }: {
  user: Profile; identity: ReactNode; client: Gateway; locale: ReturnType<typeof language>; settings: () => void;
}) {
  return <UploadsProvider locale={locale}>
    <Rail locale={locale} view={user.permissions.includes("incident.view")} settings={settings}>{identity}</Rail>
    <Greeting place={user.agency?.name ?? locale.t("consoleName")} name={user.full_name} role={roleLabel(locale.t, user.role_code)} />
    <RecoveryBoundary locale={locale}>
      <Suspense fallback={user.permissions.includes("incident.view") && <AlertStripGhost locale={locale} />}>
        <ActiveAlerts client={client} user={user} locale={locale} />
      </Suspense>
    </RecoveryBoundary>
    <div id="workspace" tabIndex={-1}>
      <Suspense fallback={<DashboardGhost locale={locale} user={user} incident={opensIncident()} />}>
        <Dashboard client={client} user={user} locale={locale} inbox={
          <RecoveryBoundary locale={locale}>
            <div id="notifications" tabIndex={-1}>
              <Suspense fallback={<Skeleton label={locale.t("loading")}><InboxGhost locale={locale} /></Skeleton>}>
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
