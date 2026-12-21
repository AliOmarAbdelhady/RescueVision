import { Building2, Layers, Search, X } from "lucide-react";
import { useId, useState } from "react";
import { layerIcons } from "./icons";
import { find, layerNames, layers, type LayerName, type Locale, type Place } from "./model";
import type { View } from "./photos";

const panel = "rounded-xl border border-border bg-glass shadow-panel backdrop-blur-panel";

export function SearchBox({ locale, places, choose }: { locale: Locale; places: readonly Place[]; choose: (place: Place) => void }) {
  const { t } = locale;
  const [text, type] = useState("");
  const list = useId();
  const rows = find(places, text);
  return <div className={panel + " min-inline-0"} role="search">
    <div className="flex items-center gap-2 px-3">
      <Search aria-hidden className="block-5 inline-5 shrink-0 text-fg-muted" />
      <input aria-label={t("mapSearch")} aria-controls={list} placeholder={t("mapSearch")} value={text} maxLength={80} type="text"
        onChange={event => { type(event.currentTarget.value); }}
        className="min-block-11 min-inline-0 flex-1 truncate bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted" />
      {text && <button type="button" aria-label={t("mapClear")} onClick={() => { type(""); }} className="grid block-9 inline-9 cursor-pointer place-items-center rounded-full hover:bg-field"><X aria-hidden className="block-4 inline-4" /></button>}
    </div>
    <ul id={list} className={text.trim() ? "border-bs border-border p-1" : "hidden"}>
      {rows.map(place => {
        const Icon = place.layer === "point" ? Search : layerIcons[place.layer];
        return <li key={place.layer + place.id}><button type="button" onClick={() => { choose(place); type(""); }}
          className="flex min-block-11 inline-full cursor-pointer items-center gap-3 rounded-lg px-2 py-1 text-start text-sm hover:bg-field focus-visible:outline-2 focus-visible:outline-accent">
          <Icon aria-hidden className="block-4 inline-4 shrink-0 text-accent" />
          <span className="grid min-inline-0"><bdi className="truncate font-medium">{place.title}</bdi><span className="truncate text-xs text-fg-muted">{place.detail.join(" · ")}</span></span>
        </button></li>;
      })}
      {!rows.length && <li className="px-2 py-3 text-sm text-fg-muted">{t("mapNoMatch")}</li>}
    </ul>
  </div>;
}

const views = { streets: "mapStreets", before: "mapBefore", after: "mapAfter" } as const;
export function LayerPanel({ locale, visible, toggle, counts, raised, raise, view, look, photographs }: {
  locale: Locale; visible: readonly LayerName[]; toggle: (name: LayerName) => void; counts: Partial<Record<LayerName, number>>;
  raised: boolean; raise: (on: boolean) => void; view: View; look: (view: View) => void; photographs: readonly View[];
}) {
  const { t } = locale;
  const [open, expand] = useState(false);
  const chip = "flex min-block-9 min-inline-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-start text-xs font-medium text-fg-muted hover:bg-field focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent/15 aria-pressed:text-fg disabled:cursor-default disabled:opacity-50";
  return <div className="grid justify-items-start gap-2">
    {open && <div className={panel + " grid max-inline-full gap-1 p-2 sm:grid-cols-2"} role="group" aria-label={t("mapLayers")}>
      {layers.map(name => {
        const Icon = layerIcons[name], count = counts[name] ?? 0;
        return <button key={name} type="button" className={chip} aria-pressed={visible.includes(name)} disabled={!count} onClick={() => { toggle(name); }}>
          <Icon aria-hidden className="block-4 inline-4 shrink-0" /><span className="me-auto truncate">{t(layerNames[name])}</span>
          <span className="tabular-nums">{count.toLocaleString(locale.locale)}</span>
        </button>;
      })}
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-expanded={open} onClick={() => { expand(!open); }}
        className={panel + " flex min-block-11 cursor-pointer items-center gap-2 px-4 text-sm font-semibold hover:bg-field focus-visible:outline-2 focus-visible:outline-accent"}>
        <Layers aria-hidden className="block-5 inline-5" />{t("mapLayers")}</button>
      <button type="button" aria-pressed={raised} onClick={() => { raise(!raised); }}
        className={panel + " flex min-block-11 cursor-pointer items-center gap-2 px-4 text-sm font-semibold hover:bg-field focus-visible:outline-2 focus-visible:outline-accent aria-pressed:text-accent"}>
        <Building2 aria-hidden className="block-5 inline-5" />{t("mapHeights")}</button>
      {photographs.length > 1 && <div className={panel + " flex p-1"} role="group" aria-label={t("mapView")}>
        {photographs.map(name => <button key={name} type="button" aria-pressed={view === name} onClick={() => { look(name); }}
          className="min-block-9 cursor-pointer rounded-lg px-3 text-sm font-semibold text-fg-muted hover:bg-field focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-accent aria-pressed:text-surface">{t(views[name])}</button>)}
      </div>}
    </div>
  </div>;
}
