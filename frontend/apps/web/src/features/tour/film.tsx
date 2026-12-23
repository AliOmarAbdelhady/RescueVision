import { Scene, Skeleton } from "@rescuevision/ui";
import {
  Check, CirclePlay, Download, Maximize, Minimize, Pause, Play, RotateCcw, Settings, SkipForward, Volume1, Volume2, VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref, type RefObject } from "react";
import type HlsPlayer from "hls.js";
import { keptSeconds, type PublicFiles } from "@rescuevision/api";
import { fill, type language } from "@rescuevision/i18n";
import { Control } from "./control";
import { useKeep } from "./keep";
import { fullScreen, useFullScreen } from "./screen";
import { player as frameStyle } from "./frame";

type Reel = NonNullable<PublicFiles["film"]>;
type Locale = ReturnType<typeof language>;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const clock = (seconds: number) => `${String(Math.floor(seconds / 60))}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// The film starts at once in a small size and grows to 2K. What is saved on this device
// (keep.ts) plays in 2K from the first picture, and needs no connection.
// Browsers without hls.js play the stream themselves, and the whole file is the last resort.
function useStream(videoRef: RefObject<HTMLVideoElement | null>, film: Reel) {
  const engine = useRef<HlsPlayer>(undefined);
  const [heights, list] = useState<number[]>([]);
  const [shown, report] = useState<number>();
  const [chosen, choose] = useState(-1);
  const best = useRef<() => void>(undefined);
  useEffect(() => {
    const player = videoRef.current;
    if (!player) return;
    let live = true;
    const whole = () => { if (live) player.src = film.url; };
    async function attach(target: HTMLVideoElement) {
      const [{ default: Hls }, kept] = await Promise.all([import("hls.js"), keptSeconds(film).catch(() => 0)]);
      if (!live) return;
      if (!Hls.isSupported()) {
        target.src = target.canPlayType("application/vnd.apple.mpegurl") ? film.stream : film.url;
        return;
      }
      const hls = new Hls({ testBandwidth: false, startFragPrefetch: true, maxBufferLength: 30, maxBufferSize: 120e6 });
      let saved = kept > film.seconds - 1;
      best.current = () => { saved = true; hls.loadLevel = hls.levels.length - 1; };
      engine.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, (_, { levels }) => {
        list(levels.map(({ height }) => height));
        if (saved) best.current?.();
        else hls.startLevel = kept > 12 ? levels.length - 1 : Math.max(0, levels.findIndex(({ height }) => height >= 720));
      });
      hls.on(Hls.Events.LEVEL_SWITCHED, (_, { level }) => { report(level); });
      hls.on(Hls.Events.ERROR, (_, problem) => {
        if (!problem.fatal) return;
        // Another size was asked for without a connection: go back to the saved one.
        if (saved && problem.type === Hls.ErrorTypes.NETWORK_ERROR && hls.loadLevel < hls.levels.length - 1) {
          choose(-1);
          best.current?.();
          hls.startLoad();
          return;
        }
        const at = target.currentTime;
        const playing = !target.paused;
        hls.destroy();
        engine.current = undefined;
        list([]);
        whole();
        target.currentTime = at;
        if (playing) target.play().catch(() => { /* The play button stays on the picture. */ });
      });
      hls.loadSource(film.stream);
      hls.attachMedia(target);
    }
    attach(player).catch(whole);
    return () => { live = false; engine.current?.destroy(); engine.current = undefined; best.current = undefined; };
  }, [film, videoRef]);
  function quality(level: number) {
    choose(level);
    if (engine.current) engine.current.nextLevel = level;
  }
  const whole = useCallback(() => { best.current?.(); }, []);
  return { heights, shown, chosen, quality, whole };
}

// How far along, without a layout on every frame.
function Bar({ share, className }: { share: number; className: string }) {
  const bar = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { if (bar.current) bar.current.style.transform = `scaleX(${String(Math.min(1, share))})`; }, [share]);
  return <span ref={bar} aria-hidden className={"absolute inset-0 origin-left " + className} />;
}

function Preview({ film, at, share }: { film: Reel; at: number; share: number }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { box.current?.style.setProperty("left", `clamp(5.5rem, ${String(share * 100)}%, 100% - 5.5rem)`); }, [share]);
  const { every, columns, count, url } = film.tiles;
  const tile = Math.min(count - 1, Math.floor(at / every));
  const [x, y] = [tile % columns * 240, Math.floor(tile / columns) * 135];
  return <div ref={box} aria-hidden className="pointer-events-none absolute inset-be-full mbe-3 grid -translate-x-1/2 justify-items-center gap-1">
    <svg viewBox={`${String(x)} ${String(y)} 240 135`} className="block-24 rounded-md border border-white/60 bg-brand-night shadow-overlay">
      <image href={url} width={columns * 240} height={Math.ceil(count / columns) * 135} />
    </svg>
    <span className="rounded-md bg-brand-night/85 px-2 text-sm font-semibold tabular-nums">{clock(at)}</span>
  </div>;
}

function Choice({ title, options, chosen, onChoose }: { title: string; options: [number, string][]; chosen: number; onChoose: (value: number) => void }) {
  return <div role="group" aria-label={title} className="grid content-start">
    <p className="px-3 py-2 text-sm text-white/70">{title}</p>
    {options.map(([value, label]) => <button key={value} type="button" role="menuitemradio" aria-checked={value === chosen} onClick={() => { onChoose(value); }}
      className="flex min-block-10 items-center gap-2 rounded-lg px-3 text-start text-sm font-medium hover:bg-white/15 focus-visible:bg-white/15">
      <Check aria-hidden className={"block-4 inline-4 shrink-0 " + (value === chosen ? "" : "invisible")} />{label}
    </button>)}
  </div>;
}

// The player people know from YouTube. `keys` makes its shortcuts work anywhere on the page.
export interface FilmControl { play: () => void; pause: () => void }
export function Film({ film, locale, keys, control, onNext, start, keep }: {
  film: Reel; locale: Locale; keep?: PublicFiles; keys?: boolean; control?: Ref<FilmControl>; onNext?: () => void; start?: boolean;
}) {
  const { t } = locale;
  const video = useRef<HTMLVideoElement>(null);
  useImperativeHandle(control, () => ({
    play: () => { video.current?.play().catch(() => { /* The play button is there. */ }); },
    pause: () => { video.current?.pause(); },
  }), []);
  const frame = useRef<HTMLDivElement>(null);
  const stream = useStream(video, film);
  const kept = useKeep(keep, video, stream.whole);
  const whole = useFullScreen();
  const [playing, play] = useState(false);
  const [begun, begin] = useState(false);
  const [ended, end] = useState(false);
  const [poster, reveal] = useState<string>();
  useEffect(() => {
    const image = new Image();
    image.onload = image.onerror = () => { reveal(film.poster); };
    image.src = film.poster;
    return () => { image.onload = image.onerror = null; };
  }, [film.poster]);
  const [waiting, wait] = useState(false);
  const [failed, fail] = useState(false);
  const [time, tick] = useState(0);
  const [loaded, load] = useState(0);
  const [sound, hear] = useState({ level: 1, muted: false });
  const [speed, hurry] = useState(1);
  const [menu, open] = useState(false);
  const [idle, rest] = useState(false);
  const [hover, point] = useState<number>();
  const [jump, tell] = useState<{ by: number; key: number }>();
  const timer = useRef<number>(undefined);
  const tapped = useRef({ at: 0, side: 0 });
  const length = film.seconds;

  const wake = useCallback(() => {
    rest(false);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { rest(true); }, 2600);
  }, []);
  useEffect(() => () => { window.clearTimeout(timer.current); }, []);
  const toggle = useCallback(() => {
    const player = video.current;
    if (!player) return;
    wake();
    if (player.paused) player.play().catch(() => { play(false); });
    else player.pause();
  }, [wake]);
  const seek = useCallback((to: number) => {
    const player = video.current;
    if (!player) return;
    const target = Math.min(length, Math.max(0, to));
    player.currentTime = target;
    tick(target);
    end(false);
    wake();
  }, [length, wake]);
  const skip = useCallback((by: number) => {
    seek((video.current?.currentTime ?? 0) + by);
    tell(last => ({ by, key: (last?.key ?? 0) + 1 }));
  }, [seek]);
  const volume = useCallback((level: number, muted = false) => {
    const player = video.current;
    if (!player) return;
    player.volume = Math.min(1, Math.max(0, level));
    player.muted = muted;
  }, []);
  const screen = useCallback(() => {
    if (frame.current) fullScreen(frame.current.closest<HTMLElement>("[data-show]") ?? frame.current, video.current);
  }, []);

  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const at = event.target instanceof HTMLElement ? event.target : null;
      const inside = Boolean(at && frame.current?.contains(at));
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !(keys || inside)) return;
      if (!inside && at?.closest("input, textarea, select, dialog, a, button")) return;
      const key = event.key.toLowerCase();
      // A focused button keeps its own space bar.
      if (key === " " && at?.closest("button")) return;
      const player = video.current;
      if (!player) return;
      const actions: Record<string, () => void> = {
        " ": toggle, k: toggle, j: () => { skip(-10); }, l: () => { skip(10); }, f: screen,
        m: () => { volume(player.volume || 1, !player.muted); }, ...(whole || inside ? {
          arrowup: () => { volume(player.volume + 0.1); wake(); }, arrowdown: () => { volume(player.volume - 0.1); wake(); },
        } : {}),
      };
      const act = actions[key] ?? (/^\d$/.test(key) ? () => { seek(length * Number(key) / 10); } : undefined);
      if (!act) return;
      event.preventDefault();
      act();
    };
    window.addEventListener("keydown", press);
    return () => { window.removeEventListener("keydown", press); };
  }, [keys, length, screen, seek, skip, toggle, volume, wake, whole]);

  // Coming from the button on the landing page, the browser usually allows this. If it
  // does not, the play button is there.
  useEffect(() => {
    if (!start) return;
    const player = video.current;
    if (!player) return;
    const go = () => { player.play().catch(() => { /* Waiting for a tap is fine. */ }); };
    player.addEventListener("canplay", go, { once: true });
    return () => { player.removeEventListener("canplay", go); };
  }, [start]);

  // One tap shows the controls, two taps jump ten seconds, as on a phone's video apps.
  function tap(side: number) {
    const now = performance.now();
    const twice = now - tapped.current.at < 320 && tapped.current.side === side;
    tapped.current = { at: now, side };
    if (twice) skip(side * 10);
    else if (idle || !playing) wake();
    else rest(true);
  }
  const quiet = playing && idle && !menu;
  const size = (height: number) => fill(t(height >= 1440 ? "filmBestSize" : "filmSize"), { height: String(height) });
  const current = stream.shown === undefined ? undefined : stream.heights[stream.shown];
  const seen = ended ? length : time;
  const SoundIcon = sound.muted || sound.level === 0 ? VolumeX : sound.level < 0.5 ? Volume1 : Volume2;

  return <div className="grid gap-3">
    <div ref={frame} data-film="" data-quiet={quiet || undefined} dir="ltr" role="group" aria-label={t("filmTitle")}
      onPointerMove={({ pointerType }) => { if (pointerType !== "touch") wake(); }} onFocus={wake}
      onPointerLeave={({ pointerType }) => { if (pointerType !== "touch") rest(true); }}
      className={frameStyle}>
      <video onLoadedData={() => { reveal(film.poster); }} ref={video} playsInline preload="auto" poster={film.poster} aria-label={t("filmTitle")} className="block-full inline-full"
        onClick={event => {
          const pointer = event.nativeEvent instanceof PointerEvent ? event.nativeEvent.pointerType : "mouse";
          if (menu) { open(false); return; }
          if (pointer !== "touch" || !begun) { toggle(); return; }
          const box = event.currentTarget.getBoundingClientRect();
          tap(event.clientX < box.left + box.width / 2 ? -1 : 1);
        }}
        onDoubleClick={event => { if (!(event.nativeEvent instanceof PointerEvent) || event.nativeEvent.pointerType !== "touch") screen(); }}
        onPlay={() => { play(true); begin(true); end(false); wake(); }} onPause={() => { play(false); }}
        onPlaying={() => { wait(false); fail(false); }} onWaiting={() => { wait(true); }} onSeeked={() => { wait(false); }}
        onEnded={() => { play(false); end(true); }} onTimeUpdate={({ currentTarget }) => { tick(currentTarget.currentTime); }}
        onProgress={({ currentTarget: { buffered, currentTime } }) => {
          for (let i = 0; i < buffered.length; i++) if (buffered.start(i) <= currentTime + 0.5 && buffered.end(i) >= currentTime) load(buffered.end(i));
        }}
        onVolumeChange={({ currentTarget }) => { hear({ level: currentTarget.volume, muted: currentTarget.muted }); }}
        onRateChange={({ currentTarget }) => { hurry(currentTarget.playbackRate); }}
        onError={() => { if (video.current?.src.endsWith(film.url)) { fail(true); wait(false); } }} />

      {!failed && ((!begun && poster !== film.poster) || (waiting && playing)) && <Skeleton fill label={t("loading")}><Scene kind="film" /></Skeleton>}
      {!begun && !failed && <button type="button" onClick={toggle} aria-label={t("filmPlay")}
        className="absolute inset-0 grid grid-rows-5 bg-brand-night/20">
        {/* The button sits on the pupil of the eye, so the name under it stays readable. */}
        <span className="row-span-3 grid block-14 inline-14 place-items-center place-self-center sm:block-20 sm:inline-20 rounded-full bg-accent text-surface shadow-overlay transition-transform duration-(--duration-enter) group-hover/film:scale-105">
          <Play aria-hidden className="ms-1 block-6 inline-6 fill-current sm:block-9 sm:inline-9" />
        </span>
      </button>}
      {jump && <span key={jump.key} data-jump="" aria-hidden className={"pointer-events-none absolute inset-bs-1/2 grid block-16 inline-16 -translate-y-1/2 place-items-center rounded-full bg-brand-night/60 font-semibold tabular-nums " + (jump.by < 0 ? "inset-s-1/8" : "inset-e-1/8")}>
        {(jump.by > 0 ? "+" : "−") + String(Math.abs(jump.by))}
      </span>}
      {ended && <div dir={locale.dir} className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-brand-night/75 p-4">
        {onNext && <button type="button" onClick={onNext} className="flex min-block-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-surface">
          <SkipForward aria-hidden className="block-5 inline-5" />{t("filmNext")}
        </button>}
        <button type="button" onClick={() => { seek(0); toggle(); }} className="flex min-block-11 items-center gap-2 rounded-full px-5 font-semibold hover:bg-white/15">
          <RotateCcw aria-hidden className="block-5 inline-5" />{t("filmAgain")}
        </button>
      </div>}

      {begun && <div data-controls="" className="absolute inset-x-0 inset-be-0 grid bg-linear-to-t from-brand-night/90 via-brand-night/50 to-transparent px-2 pbs-14 pbe-1 transition-opacity duration-(--duration-enter) group-data-quiet/film:pointer-events-none group-data-quiet/film:opacity-0 sm:px-3">
        <div className="relative mx-2 grid block-6 items-center"
          onPointerMove={({ clientX, currentTarget, pointerType }) => {
            const box = currentTarget.getBoundingClientRect();
            if (pointerType !== "touch" && box.width) point(Math.min(1, Math.max(0, (clientX - box.left) / box.width)));
          }} onPointerLeave={() => { point(undefined); }}>
          {hover !== undefined && <Preview film={film} at={hover * length} share={hover} />}
          <span className="pointer-events-none relative block-1 overflow-hidden rounded-full bg-white/25 transition-transform duration-(--duration-press) group-hover/film:scale-y-150">
            <Bar share={loaded / length} className="bg-white/35" />
            <Bar share={seen / length} className="bg-accent" />
          </span>
          <input type="range" min={0} max={length} step={1} value={Math.round(seen)} aria-label={t("filmPosition")} aria-valuetext={clock(seen)}
            onChange={event => { seek(Number(event.target.value)); }}
            // The arrows move through the show, not through the film (J and L do that).
            onKeyDown={event => { if (keys && /^Arrow(Left|Right)$/.test(event.key)) event.preventDefault(); }}
            className="absolute inset-0 cursor-pointer opacity-0" />
        </div>
        <div className="flex items-center gap-1">
          <Control icon={ended ? RotateCcw : playing ? Pause : Play} label={t(playing ? "filmPause" : "filmPlay")} onPress={toggle} />
          {onNext && <Control icon={SkipForward} label={t("filmNext")} onPress={onNext} />}
          <span className="group/sound flex items-center">
            <Control icon={SoundIcon} label={t(sound.muted ? "filmUnmute" : "filmMute")} onPress={() => { volume(sound.level || 1, !sound.muted); }} />
            <input type="range" min={0} max={1} step={0.05} value={sound.muted ? 0 : sound.level} aria-label={t("filmVolume")}
              onChange={event => { volume(Number(event.target.value)); }} data-volume="" className="inline-20 accent-accent max-sm:hidden pointer-coarse:hidden" />
          </span>
          <span className="px-2 text-sm font-medium tabular-nums">{clock(seen)}<span className="text-white/70"> / {clock(length)}</span></span>
          <span className="ms-auto flex items-center">
            <span className="relative">
              <Control icon={Settings} label={t("filmSettings")} aria-expanded={menu} onPress={() => { open(!menu); }} />
              {current !== undefined && current >= 1440 && <span aria-hidden className="pointer-events-none absolute end-0 inset-bs-0 rounded-sm bg-gold px-1 font-mono text-xs font-bold text-brand-night">{t("filmBadge")}</span>}
            </span>
            <Control icon={whole ? Minimize : Maximize} label={t(whole ? "filmSmall" : "slideFull")} onPress={screen} />
          </span>
        </div>
      </div>}
      {menu && <div role="menu" dir={locale.dir} aria-label={t("filmSettings")}
        onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); open(false); } }}
        className="absolute end-3 inset-be-16 grid max-block-3/4 grid-cols-2 gap-1 overflow-y-auto rounded-xl bg-brand-night/95 p-2 shadow-overlay">
        {stream.heights.length > 1 && <Choice title={t("filmQuality")} chosen={stream.chosen} onChoose={value => { stream.quality(value); open(false); }}
          options={[[-1, current === undefined ? t("filmAuto") : fill(t("filmAutoNow"), { height: String(current) })],
            ...stream.heights.map((height, index): [number, string] => [index, size(height)]).reverse()]} />}
        <Choice title={t("filmSpeed")} chosen={speed} options={SPEEDS.map(value => [value, value === 1 ? t("filmNormal") : `${value.toLocaleString(locale.locale)}×`])}
          onChoose={value => { if (video.current) video.current.playbackRate = value; open(false); }} />
      </div>}
    </div>
    {/* Full screen shows the film and nothing else. */}
    {kept !== undefined && !whole && <p className="flex items-center gap-2 text-sm text-fg-muted">
      {kept < 1 ? <Download aria-hidden className="block-4.5 inline-4.5 shrink-0" /> : <Check aria-hidden className="block-4.5 inline-4.5 shrink-0 text-accent" />}
      {kept < 1 ? fill(t("filmSaving"), { share: (kept * 100).toLocaleString(locale.locale, { maximumFractionDigits: 0 }) }) : t("filmSaved")}
    </p>}
    {failed && <p role="alert" className="flex items-center gap-2"><CirclePlay aria-hidden className="block-5 inline-5" />{t("filmFailed")}</p>}
  </div>;
}
