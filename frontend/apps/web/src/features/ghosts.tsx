import { Circle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Action, Bone, Scene, times, type BoneSize } from "@rescuevision/ui";

// The parts that panels repeat, with nothing in them yet. Each panel puts its own ghost together from
// these and from its real headings, buttons and row layouts.

const widths: BoneSize[] = ["lg", "md", "xl", "md", "lg"];
export const cycle = (index: number) => widths[index % widths.length] ?? "md";
const idle = () => undefined;

// A button that depends on the answer. Its width comes from its own words, or from the text it usually holds.
export function Knob({ size = "md", label = "", icon = Circle, compact }: { size?: BoneSize; label?: string; icon?: LucideIcon; compact?: boolean }) {
  return <Action pending icon={icon} compact={compact} variant="secondary" label={label} bone={label ? undefined : size} onPress={idle} />;
}

// The quiet button at the end of a row. Its words are the missing part, so the row stays calm.
// Without words it is a button with a picture only.
export function Quiet({ size, label = "", icon = Circle }: { size?: BoneSize; label?: string; icon?: LucideIcon }) {
  return <div data-tool=""><Action icon={icon} compact={!size && !label} variant="secondary" label={label} bone={size ?? true} onPress={idle} /></div>;
}

// A real button that waits: its words are known, or `name` is the length of the missing name.
export function Known({ icon, label, name, primary, pressed, expanded, compact }: {
  icon?: LucideIcon; label?: string; name?: BoneSize | number; primary?: boolean; pressed?: boolean; expanded?: boolean; compact?: boolean;
}) {
  return <Action icon={icon} compact={compact} variant={primary || pressed ? "primary" : "secondary"} label={label ?? ""} bone={name} pressed={pressed} expanded={expanded} onPress={idle} />;
}

export function Tools({ sizes }: { sizes: BoneSize[] }) {
  return <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
    {sizes.map((size, index) => <Knob key={index} size={size} />)}
  </div>;
}

// One line of a list with its own buttons at the end.
export function RowGhost({ count = 3, icon: Icon, name = "md", note = "md", buttons = [] }: {
  count?: number; icon?: LucideIcon; name?: BoneSize; note?: BoneSize; buttons?: (readonly [LucideIcon, string])[];
}) {
  return times(count, index => <article key={index} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-2">
    {Icon && <Icon aria-hidden className="block-5 inline-5 shrink-0 text-accent" />}
    <span className="me-auto text-sm font-semibold"><Bone size={index % 2 ? name : "lg"} /></span>
    <p className="text-sm text-fg-muted"><Bone size={note} /></p>
    {buttons.map(([mark, label]) => <Quiet key={label} icon={mark} label={label} />)}
  </article>);
}

// The small facts of an opened record.
export function FactsGhost({ count = 6 }: { count?: number }) {
  return <div data-facts="" className="grid min-inline-0 gap-x-6 gap-y-2 text-sm @md:grid-cols-2 @3xl:grid-cols-3">
    {times(count, index => <p key={index}><Bone size={cycle(index)} /></p>)}
  </div>;
}

// Lines of plain text, each with its own width.
export function Lines({ sizes, className }: { sizes: BoneSize[]; className?: string }) {
  return sizes.map((size, index) => <p key={index} className={className}><Bone size={size} /></p>);
}

// Events, newest first, beside a line.
export const moment = "grid gap-1 border-s-2 border-field-edge ps-4 py-2 wrap-anywhere first:border-gold";
export function TimelineGhost({ count = 3 }: { count?: number }) {
  return <ol className="grid gap-1">{times(count, index => <li key={index} className={moment}>
    <span><Bone size={index % 2 ? "md" : "lg"} /></span>
    <span className="text-sm text-fg-muted"><Bone size="md" /></span>
  </li>)}</ol>;
}

// A list whose rows open with a button that carries the name, with the state on the next line.
export const slip = "grid min-inline-0 gap-2 rounded-lg bg-surface-raised p-3";
export function SlipGhost({ icon, count = 3, children }: { icon: LucideIcon; count?: number; children?: ReactNode }) {
  return times(count, index => <article key={index} className={slip}>
    <Known icon={icon} name="lg" expanded={false} />
    {children ?? <Lines sizes={["md"]} className="text-sm font-medium" />}
  </article>);
}

// The frame of the small maps (map/canvas.tsx).
export const mapBox = "relative block-80 inline-full min-inline-0 overflow-hidden rounded-md bg-surface-raised md:block-112 xl:block-144";
export function MapGhost() {
  return <div className={mapBox}><Scene kind="map" /></div>;
}

export const modelBox = "block-80 inline-full min-inline-0 md:block-112 xl:block-144";
export function ModelGhost() { return <div className={"relative overflow-hidden rounded-lg " + modelBox}><Scene kind="model" /></div>; }
export function PictureGhost() { return <div className="relative aspect-video inline-full overflow-hidden rounded-lg"><Scene kind="picture" /></div>; }
