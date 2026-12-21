import { useEffect, useState } from "react";
import { buildMaps, supportsBackdropFilter } from "@avenra/liquid-glass";

// One normalized displacement map per shape. SVG stretches it over the backdrop,
// never the text or hit targets. All dimensions come from the rendered controls.
function lens(element: Element, round: boolean) {
  const width = Math.round(element.clientWidth);
  const height = Math.round(element.clientHeight);
  if (!width || !height) return;
  const radius = round ? Math.min(width, height) / 2 : parseFloat(getComputedStyle(element).borderTopLeftRadius);
  if (!radius) return;
  const bezel = Math.max(1, Math.round(Math.min(width, height, radius) / (height === width ? 8 : 2)));
  return buildMaps({ width, height, radius, bezelWidth: bezel, glassThickness: bezel, refractiveIndex: 1.45 });
}

export default function Optics({ rail = false }: { rail?: boolean }) {
  const [maps, update] = useState<Record<string, ReturnType<typeof lens>>>({});
  useEffect(() => {
    if (!supportsBackdropFilter() || typeof ResizeObserver === "undefined") return;
    const media = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
    const elements = document.querySelectorAll(rail ? '[data-lens="rail"]' : '[data-lens]:not([data-lens="rail"])');
    const observer = new ResizeObserver(entries => {
      const next: typeof maps = {};
      for (const { target } of entries) {
        const name = target.getAttribute("data-lens");
        if (name) next[name] = lens(target, name !== "rail");
      }
      update(current => ({ ...current, ...next }));
    });
    function observe() {
      observer.disconnect();
      if (!media.matches && document.documentElement.dataset.glass !== "off") elements.forEach(el => { observer.observe(el); });
    }
    const changes = new MutationObserver(observe);
    changes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-glass"] });
    observe();
    media.addEventListener("change", observe);
    return () => { changes.disconnect(); observer.disconnect(); media.removeEventListener("change", observe); };
  }, [rail]);
  return <svg aria-hidden className="pointer-events-none absolute block-0 inline-0">
    <defs>{Object.entries(maps).map(([name, map]) => map && <filter id={"glass-" + name} key={name}
      colorInterpolationFilters="sRGB" x="0%" y="0%" width="100%" height="100%">
      <feImage href={map.dispUrl} width="100%" height="100%" preserveAspectRatio="none" result="lens" />
      <feDisplacementMap in="SourceGraphic" in2="lens" scale={map.maxDisplacement} xChannelSelector="R" yChannelSelector="G" />
    </filter>)}</defs>
  </svg>;
}
