import { Picture } from "@rescuevision/ui";
import { useEffect, useRef } from "react";

// A small saccade towards the pointer, then return to centre. The gaze is
// decorative and only tracks on the large sign-in artwork.
export function Iris() {
  const eye = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = eye.current;
    if (!image || typeof image.animate !== "function") return;
    const enabled = matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
    let frame = 0;
    let motion: Animation | undefined;
    function gaze(event?: PointerEvent) {
      if (!image?.offsetWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!enabled.matches || document.documentElement.dataset.motion === "off") {
          motion?.cancel();
          return;
        }
        const box = image.getBoundingClientRect();
        const dx = event ? event.clientX - box.x - box.width / 2 : 0;
        const dy = event ? event.clientY - box.y - box.height / 2 : 0;
        const distance = Math.max(box.width, Math.hypot(dx, dy));
        const transform = "translate(" + String(5 * dx / distance) + "%, " + String(5 * dy / distance) + "%)";
        const from = getComputedStyle(image).transform;
        motion?.cancel();
        motion = image.animate([{ transform: from }, { transform }], {
          duration: parseFloat(getComputedStyle(image).getPropertyValue("--duration-enter")), easing: getComputedStyle(image).getPropertyValue("--ease-settle").trim(), fill: "forwards",
        });
      });
    }
    const reset = () => { gaze(); };
    const preferences = new MutationObserver(reset);
    preferences.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    enabled.addEventListener("change", reset);
    window.addEventListener("pointermove", gaze, { passive: true });
    document.documentElement.addEventListener("pointerleave", reset);
    return () => {
      preferences.disconnect();
      enabled.removeEventListener("change", reset);
      window.removeEventListener("pointermove", gaze);
      document.documentElement.removeEventListener("pointerleave", reset);
      cancelAnimationFrame(frame);
      motion?.cancel();
    };
  }, []);
  return <div data-lens="iris" className="relative grid block-scope inline-scope place-items-center rounded-full border border-accent/30 bg-surface/35 backdrop-blur-sm">
    <Picture ref={eye} src="/iris.webp" className="block-52 inline-52 rounded-full" alt="" />
    <span data-aperture="" />
  </div>;
}
