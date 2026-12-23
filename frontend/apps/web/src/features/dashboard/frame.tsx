import { Activity, ClipboardList, ListChecks, MapPinned, Siren, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { language } from "@rescuevision/i18n";
import { Bearing, Bone } from "@rescuevision/ui";

type Locale = ReturnType<typeof language>;
const cards = [
  ["activeIncidents", MapPinned, "text-accent"], ["openCases", ClipboardList, "text-gold"],
  ["sosAlerts", Siren, "text-severity-critical"], ["missions", ListChecks, "text-status-ok"],
  ["alertActive", TriangleAlert, "text-severity-high"],
] as const;

export function MetricCards({ locale, value }: { locale: Locale; value: (index: number) => ReactNode }) {
  return <dl data-metrics="" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
    {cards.map(([key, Icon, color], index) => <div key={key} className="flex min-inline-0 items-center gap-2 rounded-xl border border-border bg-glass px-4 py-3 shadow-rim sm:max-lg:flex-col sm:max-lg:items-stretch sm:max-lg:justify-between">
      <dt className="me-auto flex items-center gap-2 text-sm font-medium">
        <span data-gauge="" className="relative grid block-8 inline-8 shrink-0 place-items-center rounded-full bg-field">
          <Bearing /><Icon className={"block-4 inline-4 " + color} aria-hidden />
        </span>{locale.t(key)}</dt>
      <dd className="shrink-0 text-end text-2xl font-semibold tabular-nums sm:max-lg:text-start">{value(index)}</dd>
    </div>)}
  </dl>;
}

// The overview grid: the incident list, the map and the notifications. The loading page uses the same one.
export function OverviewFrame({ locale, name, metrics, list, map, feed }: {
  locale: Locale; name?: ReactNode; metrics: ReactNode; list: ReactNode; map: ReactNode; feed: ReactNode;
}) {
  const { t } = locale;
  return <>
    <div className="grid gap-2">
      {name && <p className="flex flex-wrap items-baseline gap-2 text-sm text-fg-muted">{t("incidentActivity")} <bdi className="font-semibold text-fg">{name}</bdi></p>}
      {metrics}
    </div>
    <div data-overview="" className="grid min-inline-0 items-start gap-4">
      <section data-widget="dispatch" id="dispatch" aria-label={t("incidents")} className="min-inline-0">{list}</section>
      <section id="incident_map" tabIndex={-1} data-widget="incident_map" aria-label={t("incidentMap")} className="grid min-inline-0 gap-3">
        <h2 className="text-xl font-semibold">{t("incidentMap")}</h2>
        {map}
      </section>
      <div data-activity="" className="min-inline-0 rounded-xl border border-border bg-glass shadow-rim">{feed}</div>
    </div>
  </>;
}

// The line above the map that says whether updates are arriving.
export function Connection({ children }: { children?: ReactNode }) {
  return <p className="flex items-center gap-2 text-sm text-fg-muted"><Activity aria-hidden className="block-4 inline-4 text-accent" />{children ?? <Bone size="lg" />}</p>;
}
