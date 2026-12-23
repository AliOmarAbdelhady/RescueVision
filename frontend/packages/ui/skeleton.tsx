import { Box, CirclePlay, ImageIcon } from "lucide-react";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";

// A skeleton is the real layout with placeholders in its slots, so the two cannot drift apart.
// Bone stands for text, Slab for a solid shape, Scene for a map or a picture.

export type BoneSize = "xs" | "sm" | "md" | "lg" | "xl" | "full";

// One line of text that has not arrived. It takes its height from the text style around it.
// Words that are already known set the width exactly; they stay invisible and silent.
// `words` is a sentence of about that many words: it wraps where the real sentence would wrap.
export function Bone({ size = "md", words, children }: { size?: BoneSize; words?: number; children?: ReactNode }) {
  const text = words ? Array.from({ length: words }, () => "nnnnn").join(" ") : children;
  return text === undefined ? <span data-bone={size} /> : <span data-bone="text">{text}</span>;
}

export function Slab({ className }: { className: string }) {
  return <span data-slab="" className={className} />;
}

const pins = ["start-1/3 inset-bs-1/3", "start-1/2 inset-bs-1/4", "start-7/12 inset-bs-1/2", "start-5/12 inset-bs-7/12", "start-3/4 inset-bs-5/12"];
const glyphs = { picture: ImageIcon, film: CirclePlay, model: Box };

// Fills its box. The map is a plain street grid with no names, so nobody can take it for data.
export function Scene({ kind }: { kind: "map" | "picture" | "film" | "model" }) {
  const Glyph = kind === "map" ? undefined : glyphs[kind];
  return <span data-scene={kind} className="absolute inset-0 grid place-items-center">
    {Glyph ? <Glyph aria-hidden className="block-12 inline-12" /> :
      pins.map(place => <span key={place} data-slab="" className={"absolute block-8 inline-8 rounded-full " + place} />)}
  </span>;
}

export function times(count: number, draw: (index: number) => ReactNode) {
  return Array.from({ length: count }, (_, index) => draw(index));
}

const Inside = createContext(false);

// A page can wait in steps: first the account, then the layout, then the data. When one skeleton replaces
// another that was already visible, it must not fade in again.
const settled = 300;
let left = -Infinity;
function useContinued(region: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const start = performance.now();
    const continued = start - left < 50;
    region.current?.toggleAttribute("data-continued", continued);
    return () => { if (continued || performance.now() - start > settled) left = performance.now(); };
  }, [region]);
}

// One announcement for each loading region. A skeleton inside another one stays silent.
export function Skeleton({ label, fill, children }: { label: string; fill?: boolean; children: ReactNode }) {
  const inside = useContext(Inside);
  const region = useRef<HTMLDivElement>(null);
  useContinued(region);
  useEffect(() => {
    const node = region.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute("data-away", !entry?.isIntersecting);
    });
    observer.observe(node);
    return () => { observer.disconnect(); };
  }, []);
  if (inside) return <div data-ghost="" className={fill ? "absolute inset-0" : "grid min-inline-0 content-start gap-3"}>{children}</div>;
  return <div ref={region} role="status" data-skeleton="" className={fill ? "pointer-events-none absolute inset-0" : "relative min-inline-0"}>
    <span className="sr-only">{label}</span>
    <div aria-hidden inert data-ghost="" className={fill ? "absolute inset-0 overflow-hidden" : "relative grid min-inline-0 content-start gap-3"}>
      <Inside value>{children}</Inside>
    </div>
  </div>;
}

// Hold the frame through both the signed download and the browser's image decode.
export function PreviewImage({ src, alt, label, onError }: {
  src?: string; alt: string; label: string; onError: () => void;
}) {
  const [decoded, setDecoded] = useState<string>();
  return <div className="relative aspect-video inline-full overflow-hidden rounded-lg">
    {src && <img key={src} src={src} alt={alt} className="absolute inset-0 block-full inline-full object-contain"
      onLoad={() => { setDecoded(src); }} onError={onError} />}
    {(!src || decoded !== src) && <Skeleton fill label={label}><Scene kind="picture" /></Skeleton>}
  </div>;
}

// Decorative marks and fixed-size artwork keep their own dimensions and accessible names.
export function Picture({ src, ...props }: Omit<ComponentProps<"img">, "onLoad" | "onError">) {
  const [settled, finish] = useState<string>();
  const complete = () => { finish(src); };
  return <img {...props} key={src} src={src} data-decoding={src !== settled || undefined}
    onLoad={complete} onError={complete} />;
}
