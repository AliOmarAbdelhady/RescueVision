import { ChevronLeft, ChevronRight, Maximize } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { PublicFiles } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui";

// A native scroll-snap strip: fingers, trackpads and screen readers already know how to use it.
// The deck reads left to right in both languages.
export function Slides({ slides, locale }: { slides: NonNullable<PublicFiles["slides"]>; locale: ReturnType<typeof language> }) {
  const { t } = locale;
  const frame = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [at, move] = useState(0);
  const last = slides.count - 1;
  const number = (value: number) => value.toLocaleString(locale.locale);
  const name = (index: number) => t("slideCount").replace("{number}", number(index + 1)).replace("{count}", number(slides.count));
  function go(index: number) {
    const box = strip.current;
    if (!box) return;
    const target = Math.min(last, Math.max(0, index));
    box.scrollTo({ left: target * box.clientWidth, behavior: Math.abs(target - at) > 1 ? "instant" : "auto" });
  }
  // Rotating a phone or leaving full screen changes the width; stay on the same slide.
  const shown = useRef(0);
  useEffect(() => { shown.current = at; }, [at]);
  useEffect(() => {
    const box = strip.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { box.scrollTo({ left: shown.current * box.clientWidth, behavior: "instant" }); });
    observer.observe(box);
    return () => { observer.disconnect(); };
  }, []);
  function full() {
    const box = frame.current;
    if (!box) return;
    (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen()).catch((cause: unknown) => { console.warn(cause); });
  }
  return <div ref={frame} data-slides="" className="grid content-center gap-3">
    <div ref={strip} dir="ltr" tabIndex={0} role="group" aria-roledescription="carousel" aria-label={t("slidesTitle")}
      className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-xl bg-brand-night shadow-panel"
      onScroll={event => { move(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth))); }}
      onKeyDown={event => {
        const target = { ArrowRight: at + 1, ArrowDown: at + 1, PageDown: at + 1, " ": at + 1, ArrowLeft: at - 1, ArrowUp: at - 1,
          PageUp: at - 1, Home: 0, End: last }[event.key];
        if (target === undefined) return;
        event.preventDefault();
        go(target);
      }}>
      {Array.from({ length: slides.count }, (_, index) => <div key={index} className="aspect-video inline-full shrink-0 snap-center snap-always">
        {Math.abs(index - at) < 3 && <img alt={name(index)} width={1920} height={1080} decoding="async"
          src={`${slides.base}/${String(index + 1)}.webp`} sizes="(min-width: 64rem) 60rem, 100vw"
          srcSet={`${slides.base}/${String(index + 1)}-small.webp 960w, ${slides.base}/${String(index + 1)}.webp 1920w`}
          className="block-full inline-full object-contain" />}
      </div>)}
    </div>
    <div dir="ltr" className="flex items-center justify-between gap-2">
      <Action compact icon={ChevronLeft} variant="secondary" label={t("slidePrevious")} disabled={at === 0} onPress={() => { go(at - 1); }} />
      <p dir={locale.dir} aria-live="polite" className="text-sm font-medium text-fg-muted tabular-nums">{name(at)}</p>
      <div className="flex gap-2">
        {typeof document.documentElement.requestFullscreen === "function" &&
          <Action compact icon={Maximize} variant="secondary" label={t("slideFull")} onPress={full} />}
        <Action compact icon={ChevronRight} variant="secondary" label={t("slideNext")} disabled={at >= last} onPress={() => { go(at + 1); }} />
      </div>
    </div>
  </div>;
}
