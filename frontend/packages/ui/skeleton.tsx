import { useEffect, useRef, useState, type ComponentProps } from "react";

export type SkeletonShape = "citizen" | "hint" | "citizenDemo" | "rows" | "row" | "form" | "dashboard" | "incident" | "map" | "live" | "media" | "overlay" | "line" | "scene" | "action" | "audit" | "rates" | "facts" | "select" | "timeline" | "count" | "people"
  | "film" | "slides" | "filmFiles" | "slideFiles" | "download" | "book" | "android";

function Records({ single = false }: { single?: boolean }) {
  return <div>{(single ? [0] : [0, 1, 2]).map(index =>
    <div key={index} data-row="" className="flex min-block-12 items-center gap-3 border-bs border-border px-2 py-2 first:border-bs-0">
      <i className="block-5 inline-5 rounded-full" />
      <i className={index === 1 ? "block-4 inline-1/3" : "block-4 inline-1/2"} />
      <i className="ms-auto block-3 inline-1/5" />
      <i className="block-4 inline-4 rounded-full" />
    </div>)}</div>;
}

interface Geometry {
  shape?: SkeletonShape;
  hint?: string;
  groups?: { title: string; detail: string }[][];
}

function Layout({ shape, hint, groups }: Geometry) {
  switch (shape) {
    case "audit": case "rates": return <div className="grid gap-3">
      {shape === "rates" && <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {[0,1,2,3].map(index => <i key={index} className="block-16 rounded-lg" />)}
      </div>}
      <div className="overflow-hidden rounded-lg border border-border">
        {[0,1,2,3].map(index => <div key={index} className="grid min-inline-96 grid-cols-3 items-center gap-3 border-bs border-border p-3 first:border-bs-0">
          <i className="block-5 inline-3/4" />
          <div className="grid gap-1"><i className="block-5 inline-2/3" />{index > 0 && <i className="block-4 inline-1/2" />}</div>
          <i className="block-5" />
        </div>)}
      </div>
    </div>;
    case "select": return <div className="grid gap-1"><i className="block-5 inline-1/3" /><i className="block-11 rounded-lg" /></div>;
    case "timeline": return <div className="grid gap-2">
      {[0,1,2].map(index => <div key={index} className="grid gap-1 border-s-2 border-border ps-3">
        <i className="block-5 inline-1/2" /><i className="block-4 inline-3/4" />
      </div>)}
    </div>;
    case "facts": return <div className="@container grid gap-3">
      <i className="block-6 inline-1/3" />
      <div className="grid gap-x-6 gap-y-2 @md:grid-cols-2 @3xl:grid-cols-3">
        {[0,1,2,3].map(index => <i key={index} className="block-5 inline-3/4" />)}
      </div>
      <div className="flex gap-2"><i className="block-11 inline-1/3 rounded-lg" /><i className="block-11 inline-1/4 rounded-lg" /></div>
    </div>;
    case "film": return <i data-film="" className="aspect-video inline-full rounded-xl" />;
    case "slides": return <div data-slides="" className="grid content-center gap-3">
      <i role="group" className="aspect-video inline-full rounded-xl" />
      <div data-bar="" className="flex items-center justify-between gap-2">
        <i className="block-11 inline-11 rounded-full" /><i className="block-5 inline-1/4" /><i className="block-11 inline-11 rounded-full" />
      </div>
    </div>;
    case "android": return <div className="grid gap-4">
      <i className="block-12 rounded-lg" />
      <div className="text-sm"><span className="rounded-md bg-fg-muted/15 text-transparent box-decoration-clone"><span className="opacity-0">{hint}</span></span></div>
      <i className="block-5 inline-1/2" />
    </div>;
    case "download": case "filmFiles": case "slideFiles": case "book": return <div className="grid gap-3">
      <i className="block-6 inline-1/3" />
      {shape === "filmFiles" && <Layout shape="film" />}
      {shape === "slideFiles" && <Layout shape="slides" />}
      {shape === "book" && <><i className="block-5 inline-1/2" /><i className="block-12 rounded-lg" /></>}
      <div className="flex gap-2"><i className="block-11 inline-1/3 rounded-lg" /><i className="block-11 inline-1/3 rounded-lg" /></div>
    </div>;
    case "overlay": return <i className="absolute inset-0" />;
    case "action": return <i className="block-11 inline-32 rounded-lg" />;
    case "count": return <i className="block-8 inline-6" />;
    case "line": return <i className="block-5 inline-2/3" />;
    case "map": case "scene": return <i className="block-80 rounded-md md:block-112 xl:block-144" />;
    case "live": return <i className="block-full rounded-xl" />;
    case "media": return <i className="aspect-video inline-full rounded-xl" />;
    case "incident": return <div className="grid gap-1 rounded-xl border border-border bg-field p-3 sm:gap-2 sm:p-5">
      <i className="block-5 inline-1/4" /><i className="block-7 inline-2/3 sm:block-8" />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <i className="block-5 inline-24" /><i className="block-6 inline-20" /><i className="block-5 inline-56" />
      </div>
    </div>;
    case "people": return <div className="grid gap-6">
      {groups?.map((group, section) => <div key={section} className="grid gap-3">
        <i className="block-6 inline-1/3" />
        <div className="grid gap-3 sm:grid-cols-2">
          {group.map(({ title, detail }) => <div key={title} className="flex items-start gap-3 rounded-xl border border-border p-4">
            <i className="mbs-0.5 block-6 inline-6 shrink-0 rounded-full" />
            <div className="grid gap-1 text-transparent">
              <div className="font-semibold"><i className="inline box-decoration-clone not-italic"><span className="opacity-0">{title}</span></i></div>
              <div className="text-sm"><i className="inline box-decoration-clone not-italic"><span className="opacity-0">{detail}</span></i></div>
            </div>
          </div>)}
        </div>
      </div>)}
      <i className="text-sm not-italic"><span className="opacity-0">{hint}</span></i>
    </div>;
    case "hint": return <i className="not-italic"><span className="opacity-0">{hint}</span></i>;
    case "citizenDemo": return <div className="grid gap-5">
      <i className="block-9 inline-2/3" /><Layout shape="hint" hint={hint} />
      <i className="block-12 rounded-lg" /><i className="block-11 rounded-lg" />
    </div>;
    case "citizen": return <div className="grid gap-5">
      <i className="block-9 inline-2/3" />
      <div className="grid gap-1"><i className="block-4 inline-1/3" /><i className="block-11 rounded-lg" /></div>
      <i className="block-12 rounded-lg" /><i className="block-11 rounded-lg" />
    </div>;
    case "form": return <div className="grid gap-5">
      <i className="block-9 inline-1/2" />
      {[0,1].map(index => <div key={index} className="grid gap-1">
        <i className="block-4 inline-1/3" /><i className="block-11 rounded-lg" />
      </div>)}
      <i className="block-12 rounded-lg" />
      <i className="block-11 rounded-lg" />
      <div className="grid border-bs border-border pbs-3">
        {[0,1,2].map(index => <div key={index} className="grid block-11 place-items-center"><i className="block-4 inline-1/2" /></div>)}
      </div>
    </div>;
    case "dashboard": return <div className="grid gap-4">
      <div data-metrics="" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[0,1,2,3,4].map(index => <div key={index} className="flex min-block-16 flex-wrap items-center gap-2 rounded-xl border border-border">
          <i className="block-8 inline-8 rounded-full" /><i className="me-auto block-4 inline-2/3 sm:inline-1/2" />
          <i className="block-8 inline-6" />
        </div>)}
      </div>
      <div data-overview="" className="grid min-inline-0 items-start gap-4">
        <Records /><i className="block-128 rounded-xl" /><Records />
      </div>
    </div>;
    case "row": return <Records single />;
    case "rows": return <div className="grid gap-3">
      <Records />
      <div className="flex items-center justify-between border-bs border-border pbs-3">
        <i className="block-5 inline-1/3" /><i className="block-11 inline-11 rounded-lg" />
      </div>
    </div>;
  }
}

export function Skeleton({ label, shape = "rows", hint, groups }: Geometry & { label: string }) {
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = region.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute("data-away", !entry?.isIntersecting);
    });
    observer.observe(node);
    return () => { observer.disconnect(); };
  }, []);
  return <div ref={region} role="status" id={shape === "live" ? "live_map" : undefined} data-skeleton={shape}
    className={shape === "live" ? "relative block-176 min-inline-0" : shape === "overlay" ? "pointer-events-none absolute inset-0" : "relative min-inline-0"}>
    <span className="sr-only">{label}</span>
    <div aria-hidden className="relative grid block-full overflow-hidden"><Layout shape={shape} hint={hint} groups={groups} /></div>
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
    {(!src || decoded !== src) && <Skeleton shape="overlay" label={label} />}
  </div>;
}

// Decorative marks and fixed-size artwork keep their own dimensions and accessible names.
export function Picture({ src, ...props }: Omit<ComponentProps<"img">, "onLoad" | "onError">) {
  const [settled, finish] = useState<string>();
  const complete = () => { finish(src); };
  return <img {...props} key={src} src={src} data-decoding={src !== settled || undefined}
    onLoad={complete} onError={complete} />;
}
