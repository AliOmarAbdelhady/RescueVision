import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";
import { useId, type ReactNode } from "react";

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

// One list row: what it is, where it stands, and a chevron. The whole row is the target.
export function RecordRow({ icon: Icon, label, code, meta, expanded, toggle, children, id }: RecordProps) {
  const note = useId();
  const Chevron = expanded === undefined ? ChevronRight : ChevronDown;
  return <article id={id} tabIndex={id ? -1 : undefined} data-record="" className="grid min-inline-0 border-bs border-border first:border-bs-0">
    <button type="button" aria-label={label} aria-describedby={meta ? note : undefined} aria-expanded={expanded} onClick={toggle}
      className="group flex min-block-12 min-inline-0 cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-field focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-expanded:bg-field">
      <Icon aria-hidden className="block-5 inline-5 shrink-0 text-accent" />
      <span className="flex min-inline-0 grow flex-wrap items-center gap-x-3 gap-y-1">
        <span className="me-auto flex min-inline-0 flex-wrap items-baseline gap-x-2 text-sm font-semibold">
          {code && <bdi className="font-mono text-xs font-normal text-fg-muted">{code}</bdi>}
          <bdi className="min-inline-0 wrap-anywhere">{label}</bdi>
        </span>
        {meta && <span id={note} data-meta="" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted tabular-nums">{meta}</span>}
      </span>
      <Chevron aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted motion-safe:transition-transform group-aria-expanded:rotate-180 rtl:not-group-aria-expanded:-scale-x-100" />
    </button>
    {expanded && <div className="@container grid min-inline-0 gap-3 px-2 pbs-3 pbe-4 @md:ps-10">{children}</div>}
  </article>;
}
