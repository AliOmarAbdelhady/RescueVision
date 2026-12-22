import { Skeleton } from "@rescuevision/ui";
import { ChevronLeft, ChevronRight, Maximize, Minimize } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PublicFiles, SlideScene } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Control } from "./control";
import { canFill, fullScreen, useFullScreen } from "./screen";

type Deck = NonNullable<PublicFiles["slides"]>;
type Layer = SlideScene["layers"][number];

// A layer is as wide as the slide and shrunk to its place, so moving it costs no layout.
const place = ({ x, y, w }: Layer, slide: number) =>
  `translate(${String(x * 100)}cqw, ${String(y * 100 / slide)}cqw) scale(${String(w)})`;
const spot = (finger?: { clientX: number; clientY: number }) => finger && { x: finger.clientX, y: finger.clientY };
const calm = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const WIDE = 16 / 9;
const SIZES = "100vw";
const sources = (base: string, index: number) => `${base}/${String(index + 1)}-small.webp 1280w, ${base}/${String(index + 1)}.webp 2560w`;

// Which slide is shown and which one it came from. `go` says whether anything moved.
export function useDeck(count: number) {
  const [view, show] = useState<{ at: number; from?: number }>({ at: 0 });
  const latest = useRef(0);
  const go = useCallback((index: number) => {
    const target = Math.min(count - 1, Math.max(0, index));
    const from = latest.current;
    if (target === from) return false;
    latest.current = target;
    show({ at: target, from });
    return true;
  }, [count]);
  const step = useCallback((by: number) => go(latest.current + by), [go]);
  return { ...view, go, step };
}

// Plays the deck as PowerPoint does. An object with the same name on two slides travels to
// its new place and size (Morph), and the rest of the slide fades. The server reads both
// from the PPTX (deploy/scripts/media.py). The deck runs left to right in both languages.
// `onEdge` continues past the first and the last slide.
export function Slides({ slides, locale, deck, onEdge }: {
  slides: Deck; locale: ReturnType<typeof language>; deck: ReturnType<typeof useDeck>; onEdge?: (by: number) => void;
}) {
  const { t } = locale;
  const frame = useRef<HTMLDivElement>(null);
  const [settled, settle] = useState(false);
  const page = useRef<HTMLImageElement>(null);
  const layers = useRef(new Map<string, HTMLImageElement>());
  const touch = useRef<{ x: number; y: number }>(undefined);
  const { at, from, go } = deck;
  const whole = useFullScreen();
  const last = slides.count - 1;
  const number = (value: number) => value.toLocaleString(locale.locale);
  const name = (index: number) => t("slideCount").replace("{number}", number(index + 1)).replace("{count}", number(slides.count));
  const picture = (index: number) => ({ srcSet: sources(slides.base, index), sizes: SIZES });
  function step(by: number) {
    if (!deck.step(by)) onEdge?.(by);
  }

  const now = slides.scenes[at];
  const before = from === undefined ? undefined : slides.scenes[from];
  // Before the first paint of a new slide, so nothing jumps to its end and back.
  useLayoutEffect(() => {
    const picture = page.current;
    if (!now || !picture || typeof picture.animate !== "function") return;
    // PowerPoint keeps the duration on the slide that comes in.
    const duration = before && !calm() ? now.ms : 0;
    const running = now.layers.flatMap(layer => {
      const start = before?.layers.find(({ id }) => id === layer.id);
      const element = layers.current.get(layer.id);
      const end = { transform: place(layer, WIDE), opacity: 1 };
      return element ? [element.animate([start ? { transform: place(start, WIDE), opacity: 1 } : { ...end, opacity: 0 }, end],
        { duration, easing: "cubic-bezier(0.45, 0, 0.2, 1)", fill: "both" })] : [];
    });
    running.push(picture.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * 0.75, easing: "ease-in-out", fill: "both" }));
    // Everything starts together, once the new picture can be drawn.
    let live = true;
    if (duration) {
      running.forEach(part => { part.pause(); });
      const start = () => { if (live) running.forEach(part => { part.play(); }); };
      picture.decode().then(start, start);
    }
    return () => { live = false; running.forEach(part => { part.cancel(); }); };
  }, [now, before]);

  // The neighbours are ready before anyone asks for them.
  useEffect(() => {
    for (const index of [at + 1, at + 2, at - 1]) {
      if (index < 0 || index > last) continue;
      const next = new Image();
      next.sizes = SIZES;
      next.srcset = sources(slides.base, index);
    }
  }, [at, last, slides.base]);

  function full() {
    const box = frame.current;
    if (!box) return;
    // The arrow keys and a presenter's clicker work at once.
    box.querySelector<HTMLElement>('[role="group"]')?.focus();
    fullScreen(box.closest<HTMLElement>("[data-show]") ?? box);
  }
  return <div ref={frame} data-slides="" className="grid content-center gap-3">
    <div dir="ltr" tabIndex={0} role="group" aria-roledescription="carousel" aria-label={t("slidesTitle")}
      className="@container relative aspect-video inline-full touch-pan-y touch-pinch-zoom overflow-hidden rounded-xl bg-brand-night shadow-panel select-none"
      onClick={() => { step(1); }}
      onTouchStart={({ touches }) => { touch.current = touches.length === 1 ? spot(touches[0]) : undefined; }}
      onTouchEnd={event => {
        const begin = touch.current;
        const end = spot(event.changedTouches[0]);
        touch.current = undefined;
        if (!begin || !end) return;
        const [x, y] = [end.x - begin.x, end.y - begin.y];
        if (Math.abs(x) < 40 || Math.abs(x) < Math.abs(y) * 1.5) return;
        event.preventDefault();
        step(x < 0 ? 1 : -1);
      }}
      onKeyDown={event => {
        const by = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 }[event.key];
        const jump = { Home: 0, End: last }[event.key];
        if (event.altKey || event.ctrlKey || event.metaKey || (by === undefined && jump === undefined)) return;
        event.preventDefault();
        if (by !== undefined) step(by);
        else if (jump !== undefined) go(jump);
      }}>
      {from !== undefined && <img key={from} alt="" {...picture(from)} draggable={false} className="absolute inset-0 block-full inline-full" />}
      {!settled && from === undefined && <Skeleton shape="overlay" label={t("loading")} />}
      <img key={at} onLoad={() => { settle(true); }} onError={() => { settle(true); }} ref={page} alt={name(at)} {...picture(at)} width={2560} height={1440} draggable={false} className="absolute inset-0 block-full inline-full" />
      {now?.layers.map(layer => <img key={layer.id} alt="" src={layer.src} draggable={false}
        ref={element => { if (element) layers.current.set(layer.id, element); else layers.current.delete(layer.id); }}
        className="pointer-events-none absolute start-0 inset-bs-0 inline-full origin-top-left opacity-0 will-change-transform" />)}
    </div>
    <div dir="ltr" data-bar="" className="flex items-center justify-between gap-2">
      <Control icon={ChevronLeft} label={t("slidePrevious")} disabled={at === 0 && !onEdge} onPress={() => { step(-1); }} />
      <p dir={locale.dir} aria-live="polite" className="grow text-center text-sm font-medium text-fg-muted tabular-nums">{name(at)}</p>
      {canFill() && <Control icon={whole ? Minimize : Maximize} label={t(whole ? "filmSmall" : "slideFull")} onPress={full} />}
      <Control icon={ChevronRight} label={t("slideNext")} disabled={at >= last && !onEdge} onPress={() => { step(1); }} />
    </div>
  </div>;
}
