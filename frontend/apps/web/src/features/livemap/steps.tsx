import { ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, MapPin, Navigation, Undo2, type LucideIcon } from "lucide-react";
import type { RouteStep } from "@rescuevision/api";
import { distance } from "@rescuevision/i18n";
import { fill } from "../common";
import { type Locale, type Point } from "./model";

const signs: Record<RouteStep["turn"], LucideIcon> = {
  DEPART: Navigation, CONTINUE: ArrowUp, SLIGHT_LEFT: ArrowUpLeft, SLIGHT_RIGHT: ArrowUpRight, LEFT: CornerUpLeft, RIGHT: CornerUpRight,
  SHARP_LEFT: CornerUpLeft, SHARP_RIGHT: CornerUpRight, UTURN: Undo2,
};

export function Steps({ steps, end, locale, show }: { steps: readonly RouteStep[]; end: string; locale: Locale; show: (at: Point) => void }) {
  const { t } = locale;
  return <section className="grid gap-1" aria-label={t("mapSteps")}>
    <h4 className="text-sm font-semibold">{t("mapSteps")}</h4>
    <ol className="grid">{steps.map((step, index) => {
      const Sign = signs[step.turn];
      return <li key={index} className="border-bs border-border first:border-none">
        <button type="button" onClick={() => { show([step.at.lon, step.at.lat]); }}
          className="flex min-block-11 inline-full cursor-pointer items-center gap-3 rounded-lg px-1 py-2 text-start text-sm hover:bg-field focus-visible:outline-2 focus-visible:outline-accent">
          <Sign aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
          <span className="me-auto min-inline-0 wrap-anywhere">{fill(t(`turn${step.turn}`), { street: step.street ?? t("mapUnnamed") })}</span>
          <span className="shrink-0 text-xs text-fg-muted tabular-nums">{distance(locale, step.length_m)}</span>
        </button>
      </li>;
    })}
      <li className="flex min-block-11 items-center gap-3 border-bs border-border px-1 py-2 text-sm font-medium">
        <MapPin aria-hidden className="block-5 inline-5 shrink-0 text-severity-critical" />
        <span className="wrap-anywhere">{fill(t("mapArrived"), { place: end })}</span>
      </li>
    </ol>
  </section>;
}
