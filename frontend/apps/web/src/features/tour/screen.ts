import { useSyncExternalStore } from "react";

const listen = (change: () => void) => {
  document.addEventListener("fullscreenchange", change);
  return () => { document.removeEventListener("fullscreenchange", change); };
};
export const useFullScreen = () => useSyncExternalStore(listen, () => Boolean(document.fullscreenElement), () => false);
export const canFill = () => typeof document.documentElement.requestFullscreen === "function";

// An iPhone gives the whole screen to a video only, so the film uses that there.
export function fullScreen(box: HTMLElement, video?: HTMLVideoElement | null) {
  if (document.fullscreenElement) document.exitFullscreen().catch(warn);
  else if (canFill()) box.requestFullscreen().catch(warn);
  else if (video && "webkitEnterFullscreen" in video) (video as HTMLVideoElement & { webkitEnterFullscreen: () => void }).webkitEnterFullscreen();
}
const warn = (cause: unknown) => { console.warn(cause); };
