import { flushSync } from "react-dom";

const still = () => document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;

// The browser skips the picture when the window is hidden or resized. The page has changed all the same.
const quiet = (reason: unknown) => { if (!(reason instanceof DOMException)) console.warn(reason); };

// The lens of the code entry opens and the next page is behind it. The page changes at once in the document, so
// nothing waits for the picture, and a browser without view transitions only skips the picture.
export function through(change: () => void) {
  if (!("startViewTransition" in document) || document.hidden) { change(); return; }
  const lens = document.querySelector("[data-code-lens]")?.getBoundingClientRect();
  const page = document.documentElement;
  const calm = still() || !lens;
  if (!calm) page.dataset.opening = "";
  const view = document.startViewTransition(() => { flushSync(change); });
  view.ready.then(() => {
    if (calm) return;
    const x = lens.x + lens.width / 2;
    const y = lens.y + lens.height / 2;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const at = ` at ${String(x)}px ${String(y)}px)`;
    page.animate({ clipPath: [`circle(0px${at}`, `circle(${String(far)}px${at}`] },
      { duration: 560, easing: "cubic-bezier(.7,0,.2,1)", fill: "both", pseudoElement: "::view-transition-new(root)" });
  }).catch(quiet);
  view.finished.finally(() => { delete page.dataset.opening; }).catch(quiet);
}
