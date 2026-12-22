import { useEffect, useState, type RefObject } from "react";
import { keepShow, publicFiles, type PublicFiles } from "@rescuevision/api";

const pause = (ms: number) => new Promise<void>(resolve => { window.setTimeout(resolve, ms); });

// Mobile data is paid for, so a phone on it streams and does not save 250 MB.
function metered() {
  const link = "connection" in navigator ? navigator.connection as { saveData?: boolean; type?: string } | undefined : undefined;
  return Boolean(link?.saveData) || link?.type === "cellular";
}

// The files this page was made of, as the browser itself loaded them.
const page = () => Array.from(new Set(performance.getEntriesByType("resource").map(({ name }) => new URL(name))
  .filter(({ origin, pathname, search }) => origin === window.location.origin && !search && /^\/(assets\/.+|[\w-]+\.\w+)$/.test(pathname) && pathname !== "/sw.js")
  .map(({ pathname }) => pathname)));

async function ready() {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD || metered()) return false;
  await navigator.serviceWorker.register("/sw.js");
  // Ask the browser not to clear it when the disk is full. A refusal changes nothing else.
  await navigator.storage.persist();
  return true;
}

const enough = (video: HTMLVideoElement | null) => {
  if (!video || video.ended) return true;
  for (let i = 0; i < video.buffered.length; i++) {
    const end = video.buffered.end(i);
    if (video.buffered.start(i) <= video.currentTime + 0.5 && (end - video.currentTime > 12 || end > video.duration - 1)) return true;
  }
  return false;
};

// Saves the whole show while people watch it. The player always gets the connection first.
export function useKeep(files: PublicFiles | undefined, video: RefObject<HTMLVideoElement | null>, whole: () => void) {
  const [share, report] = useState<number>();
  useEffect(() => {
    if (!files?.film) return;
    let live = true;
    const turn = async () => { while (live && !enough(video.current)) await pause(400); };
    ready().then(async able => {
      if (!able) return;
      await turn();
      await keepShow(files, { page, turn, live: () => live, tidy: true, report: value => { if (live) report(value); } });
      if (live) whole();
    }).catch((cause: unknown) => { console.warn(cause); });
    return () => { live = false; };
  }, [files, video, whole]);
  return share;
}

// On the landing page of a computer the show is saved before anyone opens it.
export function useEarly(on: boolean) {
  useEffect(() => {
    if (!on || typeof window.matchMedia !== "function" || !window.matchMedia("(min-width: 64rem)").matches) return;
    let live = true;
    const timer = window.setTimeout(() => {
      // Hidden for people who are signed in: they came to work.
      if (!document.querySelector<HTMLElement>("[data-about]")?.offsetParent) return;
      ready().then(async able => {
        if (!able) return;
        await Promise.all([import("../../routes/tour"), import("hls.js")]);
        await keepShow(await publicFiles(), { page, turn: () => Promise.resolve(), live: () => live, tidy: false, report: () => undefined });
      }).catch((cause: unknown) => { console.warn(cause); });
    }, 1500);
    return () => { live = false; window.clearTimeout(timer); };
  }, [on]);
}
