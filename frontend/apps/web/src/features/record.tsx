import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";
import { Bone, times, type BoneSize } from "@rescuevision/ui";

interface RecordProps {
  icon: LucideIcon;
  label: string;
  code?: string;
  meta?: ReactNode;
  // Left out when the row opens another view instead of unfolding in place.
  expanded?: boolean;
  toggle: () => void;
  children?: ReactNode;
  id?: string;
}

const shell = "grid min-inline-0 border-bs border-border first:border-bs-0";
const target = "group flex min-block-12 min-inline-0 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-field focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-expanded:bg-field";

// The inside of a row, shared by the real one and its placeholder.
function Face({ icon: Icon, code, label, meta, note, unfolds }: {
  icon: LucideIcon; code?: ReactNode; label: ReactNode; meta?: ReactNode; note?: string; unfolds: boolean;
}) {
  const Chevron = unfolds ? ChevronDown : ChevronRight;
  return <>
    <Icon aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
    <span className="flex min-inline-0 grow flex-wrap items-center gap-x-3 gap-y-1">
      <span className="me-auto flex min-inline-0 flex-wrap items-baseline gap-x-2 text-sm font-semibold">
        {code && <bdi className="font-mono text-xs font-normal text-fg-muted">{code}</bdi>}
        <bdi className="min-inline-0 wrap-anywhere">{label}</bdi>
      </span>
      {meta && <span id={note} data-meta="" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted tabular-nums">{meta}</span>}
    </span>
    <Chevron aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted motion-safe:transition-transform group-aria-expanded:rotate-180 rtl:not-group-aria-expanded:-scale-x-100" />
  </>;
}

// One list row: what it is, where it stands, and a chevron. The whole row is the target.
export function RecordRow({ icon, label, code, meta, expanded, toggle, children, id }: RecordProps) {
  const note = useId();
  return <article id={id} tabIndex={id ? -1 : undefined} data-record="" className={shell}>
    <button type="button" aria-label={label} aria-describedby={meta ? note : undefined} aria-expanded={expanded} onClick={toggle} className={target}>
      <Face icon={icon} code={code} label={label} meta={meta} note={note} unfolds={expanded !== undefined} />
    </button>
    {expanded && <div className="@container grid min-inline-0 gap-3 px-2 pbs-3 pbe-4 @md:ps-10">{children}</div>}
  </article>;
}

const lengths = [4, 3, 5, 6, 3];

// The same rows before they arrive. The icon and the chevron are known, the words are not.
// `long` adds words for lists whose names are usually longer.
export function RecordGhost({ icon, count = 4, code, meta = ["sm", "md"], long = 0, opens }: {
  icon: LucideIcon; count?: number; code?: boolean; meta?: BoneSize[]; long?: number; opens?: boolean;
}) {
  return times(count, index => <article key={index} data-record="" className={shell}>
    <button type="button" className={target}>
      <Face icon={icon} code={code && <Bone size="sm" />} label={<Bone words={(lengths[index % lengths.length] ?? 4) + long} />}
        meta={meta.length > 0 && meta.map((size, place) => <Bone key={place} size={size} />)} unfolds={!opens} />
    </button>
  </article>);
}
