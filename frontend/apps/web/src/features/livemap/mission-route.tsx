import { Skeleton } from "@rescuevision/ui";
import { TriangleAlert, X } from "lucide-react";
import { describe } from "../common";
import type { board } from "@rescuevision/api/src/board";
import { distance, minutes } from "@rescuevision/i18n";
import { activeRoute, type Guidance } from "./guidance";
import { RouteBadge } from "./card";
import { type Locale, type Point } from "./model";
import { Steps } from "./steps";

type Query = ReturnType<ReturnType<typeof board>["useMissionRoute"]>;

// The route a crew was sent, with the warning that matters if a road on it has closed since.
export function MissionRoute({ query, connection, title, own, locale, close, show }: {
  query: Query; connection: Guidance; title: string; own: boolean; locale: Locale; close: () => void; show: (at: Point) => void;
}) {
  const { t } = locale;
  const route = activeRoute(connection, query.data);
  return <section className="grid min-inline-0 gap-3" aria-label={t(own ? "mapYourRoute" : "mapMissionRoute")}>
    <div className="flex items-start gap-2">
      <RouteBadge own={own} />
      <div className="me-auto min-inline-0">
        <h3 className="text-base font-semibold">{t(own ? "mapYourRoute" : "mapMissionRoute")}</h3>
        <p className="text-sm text-fg-muted wrap-anywhere"><bdi>{title}</bdi></p>
      </div>
      <button type="button" aria-label={t("mapClose")} title={t("mapClose")} onClick={close} className="grid block-9 inline-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-field"><X aria-hidden className="block-5 inline-5" /></button>
    </div>
    {query.isLoading && connection === "connecting" && <Skeleton shape="timeline" label={t("loading")} />}
    {!query.isLoading && connection === "connecting" && <p role="status" className="text-sm">{t("loading")}</p>}
    {query.error && <p role="alert" className="text-sm">{describe(locale, query.error).message}</p>}
    {connection === "stale" && !query.error && <p role="alert" className="text-sm">{t("routeUnavailable")}</p>}
    {connection === "live" && query.data === null && <p role="status" className="text-sm text-fg-muted">{t("mapNoRoute")}</p>}
    {connection === "live" && query.data && !route && <p role="alert" className="flex items-center gap-2 text-sm font-semibold text-severity-critical"><TriangleAlert aria-hidden className="block-5 inline-5 shrink-0" />{t("routeStop")}</p>}
    {route && <>
      <p className="flex items-baseline gap-3"><strong className="text-xl tabular-nums">{minutes(locale, route.est_travel_s)}</strong>
        <span className="text-sm text-fg-muted tabular-nums">{distance(locale, route.length_m)}</span></p>
      <Steps steps={route.steps} end={title} locale={locale} show={show} />
    </>}
  </section>;
}
