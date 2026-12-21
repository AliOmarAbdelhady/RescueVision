// MapLibre needs physical pixel insets. Let CSS resolve direction, responsive
// dock width and the user's font scale before reading the four physical sides.
type Padding = Pick<CSSStyleDeclaration, "scrollPaddingTop" | "scrollPaddingBottom" | "scrollPaddingLeft" | "scrollPaddingRight">;

export function mapInsets(style: Padding) {
  const pixels = (value: string) => parseFloat(value) || 0;
  return {
    top: pixels(style.scrollPaddingTop), bottom: pixels(style.scrollPaddingBottom),
    left: pixels(style.scrollPaddingLeft), right: pixels(style.scrollPaddingRight),
  };
}

export function framing(host: HTMLElement) {
  return mapInsets(getComputedStyle(host));
}

export function motionMillis(value: string) {
  const time = value.trim();
  return (parseFloat(time) || 0) * (time.endsWith("ms") ? 1 : 1000);
}

export function stillMap() {
  return document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mapDuration(action: "camera" | "photo" | "unit") {
  if (stillMap()) return 0;
  const style = getComputedStyle(document.documentElement);
  const enter = motionMillis(style.getPropertyValue("--duration-enter"));
  const press = motionMillis(style.getPropertyValue("--duration-press"));
  return { camera: enter * 3, photo: enter * 2 + press, unit: enter * 4 + press }[action];
}
