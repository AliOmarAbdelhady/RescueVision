import { useEffect, useRef, useState } from "react";
import type { PublicFiles } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";

// Adaptive streaming: the picture size follows the connection. Safari and new Chrome
// play the stream themselves, other browsers use hls.js, and the whole file is the last resort.
export function Film({ film, locale }: { film: NonNullable<PublicFiles["film"]>; locale: ReturnType<typeof language> }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    const player = video.current;
    if (!player) return;
    let live = true;
    let stop: (() => void) | undefined;
    const whole = () => { if (live) player.src = film.url; };
    async function attach(target: HTMLVideoElement) {
      const { default: Hls } = await import("hls.js");
      if (!live) return;
      if (!Hls.isSupported()) {
        target.src = target.canPlayType("application/vnd.apple.mpegurl") ? film.stream : film.url;
        return;
      }
      const hls = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 40 });
      stop = () => { hls.destroy(); };
      hls.on(Hls.Events.ERROR, (_, problem) => {
        if (!problem.fatal) return;
        const at = target.currentTime;
        hls.destroy();
        stop = undefined;
        whole();
        target.currentTime = at;
      });
      hls.loadSource(film.stream);
      hls.attachMedia(target);
    }
    attach(player).catch(whole);
    return () => { live = false; stop?.(); };
  }, [film]);
  return <div className="grid gap-3">
    <video ref={video} controls playsInline preload="metadata" poster={film.poster} aria-label={locale.t("filmTitle")}
      onError={() => { if (video.current?.src.endsWith(film.url)) fail(true); }} onPlaying={() => { fail(false); }}
      className="aspect-video inline-full rounded-xl bg-brand-night shadow-panel" />
    {failed && <p role="alert">{locale.t("filmFailed")}</p>}
  </div>;
}
