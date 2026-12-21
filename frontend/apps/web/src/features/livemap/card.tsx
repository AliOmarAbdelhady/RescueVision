import { coordinates } from "@rescuevision/i18n";
import { MapPin, Navigation, Route, X } from "lucide-react";
import { Action } from "@rescuevision/ui";
import type { Locale, Place } from "./model";
import type { End } from "./planner";

export function PlaceCard({ place, locale, plan, close, route }: {
  place: Place; locale: Locale; plan?: (end: End) => void; close: () => void; route?: () => void;
}) {
  const { t } = locale;
  return <article className="grid min-inline-0 gap-3" aria-label={place.title}>
    <div className="flex items-start gap-2">
      <h3 className="me-auto min-inline-0 text-lg font-semibold wrap-anywhere"><bdi>{place.title}</bdi></h3>
      <button type="button" aria-label={t("mapClose")} title={t("mapClose")} onClick={close}
        className="grid block-9 inline-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-field"><X aria-hidden className="block-5 inline-5" /></button>
    </div>
    {place.detail.length > 0 && <ul className="flex flex-wrap gap-1.5">{place.detail.map((line, index) =>
      <li key={index} className="rounded-full bg-field px-2.5 py-1 text-xs font-medium"><bdi>{line}</bdi></li>)}</ul>}
    <p className="flex items-center gap-2 text-sm text-fg-muted tabular-nums"><MapPin aria-hidden className="block-4 inline-4 shrink-0" /><bdi>{coordinates(locale, { lon: place.at[0], lat: place.at[1] })}</bdi></p>
    {(plan ?? route) && <div className="flex flex-wrap gap-2">
      {plan && <>
        <Action icon={Navigation} label={t("mapToHere")} onPress={() => { plan("end"); }} />
        <Action icon={MapPin} variant="secondary" label={t("mapFromHere")} onPress={() => { plan("start"); }} />
      </>}
      {route && <Action icon={Route} variant="secondary" label={t("mapMissionRoute")} onPress={route} />}
    </div>}
  </article>;
}

export const RouteBadge = ({ own }: { own: boolean }) => own ? <Navigation aria-hidden className="block-5 inline-5 text-accent" /> : <Route aria-hidden className="block-5 inline-5 text-gold" />;
