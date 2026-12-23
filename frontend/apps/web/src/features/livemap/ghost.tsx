import { Building2, Layers, Maximize, Navigation, Route, Search } from "lucide-react";
import { Bone, Scene, Skeleton, Slab, times } from "@rescuevision/ui";
import type { language } from "@rescuevision/i18n";

type Locale = ReturnType<typeof language>;

// The frame and the tools of the live map, shared with its loading state so both keep one layout.
export const mapFrame = "@container relative scroll-p-15 block-176 min-inline-0 overflow-hidden rounded-xl border border-border bg-surface text-fg";
export const mapDock = "pointer-events-none absolute inset-bs-3 inset-be-20 start-3 z-20 flex flex-col gap-2 inline-88";
export const mapShelf = "absolute inset-be-3 start-3 z-20 max-inline-full";
export const mapPanel = "rounded-xl border border-border bg-glass shadow-panel backdrop-blur-panel";
export const mapChip = "flex min-block-11 cursor-pointer items-center gap-2 rounded-xl border border-border bg-glass px-4 text-sm font-semibold shadow-panel hover:bg-field focus-visible:outline-2 focus-visible:outline-accent";

// Streets without names, five empty pins and the map's own buttons.
export function MapScene() {
  return <>
    <Scene kind="map" />
    <div className="absolute inset-bs-3 end-3 grid gap-3">
      <Slab className="block-10 inline-10 rounded-lg" /><Slab className="block-30 inline-10 rounded-lg" />
    </div>
  </>;
}

// The whole map before its code and its board have arrived. The words of the tools are known.
export function LiveMapGhost({ locale, planner }: { locale: Locale; planner?: boolean }) {
  const { t } = locale;
  return <Skeleton label={t("loading")}>
    <div id="live_map" className={mapFrame}>
      <MapScene />
      <div className={mapDock} data-dock="">
        <div className={mapPanel + " flex min-block-11 min-inline-0 items-center gap-2 px-3 text-sm text-fg-muted"}>
          <Search aria-hidden className="block-5 inline-5 shrink-0" /><span className="truncate">{t("mapSearch")}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {planner && <span className={mapChip}><Route aria-hidden className="block-5 inline-5" />{t("mapDirections")}</span>}
          <span className={mapChip}><Maximize aria-hidden className="block-5 inline-5" />{t("mapFit")}</span>
        </div>
      </div>
      <div className={mapShelf + " flex flex-wrap items-center gap-2"}>
        <span className={mapPanel + " flex min-block-11 items-center gap-2 px-4 text-sm font-semibold"}><Layers aria-hidden className="block-5 inline-5" />{t("mapLayers")}</span>
        <span className={mapPanel + " flex min-block-11 items-center gap-2 px-4 text-sm font-semibold"}><Building2 aria-hidden className="block-5 inline-5" />{t("mapHeights")}</span>
      </div>
    </div>
  </Skeleton>;
}

// A route that is on its way: the time and the length, then the turns.
export function StepsGhost({ locale }: { locale: Locale }) {
  return <>
    <p className="flex items-baseline gap-3"><strong className="text-xl"><Bone size="sm" /></strong><span className="text-sm text-fg-muted"><Bone size="sm" /></span></p>
    <section className="grid gap-1"><h4 className="text-sm font-semibold">{locale.t("mapSteps")}</h4>
      <ol className="grid">{times(5, index => <li key={index} className="flex min-block-11 items-center gap-3 border-bs border-border px-1 py-2 text-sm first:border-none">
        <Navigation aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
        <span className="me-auto min-inline-0"><Bone size={index % 2 ? "md" : "lg"} /></span><span className="text-xs"><Bone size="xs" /></span>
      </li>)}</ol>
    </section>
  </>;
}
export function OptionsGhost() {
  return <ul className="grid gap-2">{times(2, index => <li key={index} className="grid gap-0.5 rounded-lg border border-border bg-field/55 px-3 py-2">
    <span className="flex items-baseline justify-between gap-2"><strong className="text-lg"><Bone size="sm" /></strong><span className="text-sm"><Bone size="xs" /></span></span>
    <span className="text-xs"><Bone size="sm" /></span>
  </li>)}</ul>;
}
