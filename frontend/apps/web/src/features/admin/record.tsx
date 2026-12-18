import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Action } from "@rescuevision/ui";

interface RecordProps {
  icon: LucideIcon;
  label: string;
  summary?: ReactNode;
  expanded: boolean;
  toggle: () => void;
  children: ReactNode;
}

export function AdminRecord({ icon: Icon, label, summary, expanded, toggle, children }: RecordProps) {
  return <article className="grid min-inline-0 gap-3 border-bs border-border pbs-3">
    <div className="flex flex-col gap-2 @md:flex-row @md:items-center @md:gap-4">
      <div className="flex min-inline-0 grow items-center gap-3">
        <Icon aria-hidden className={expanded ? "block-5 inline-5 shrink-0 text-gold" : "block-5 inline-5 shrink-0 text-accent"} />
        <div className="grid min-inline-0 grow">
          <Action variant="secondary" expanded={expanded} label={label} onPress={toggle} />
        </div>
      </div>
      {summary && <div className="self-start rounded-md bg-field px-3 py-1 text-sm font-medium text-fg-muted @md:self-center">{summary}</div>}
    </div>
    {expanded && <div className="@container grid min-inline-0 gap-3 border-s-2 border-gold ps-3 @md:ps-5">{children}</div>}
  </article>;
}
