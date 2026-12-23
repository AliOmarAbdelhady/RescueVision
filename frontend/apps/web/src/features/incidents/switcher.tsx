import { ArrowLeftRight, MapPinned } from "lucide-react";
import { useState } from "react";
import { useIncidents } from "@rescuevision/api";
import { Action, Bone, times } from "@rescuevision/ui";
import { cycle, Known } from "../ghosts";
import { Find } from "./find";
import { Controls, type Props } from "./incident-controls";

function Choices({ client, scope, locale, selection, select }: Omit<Props, "user">) {
  const { t } = locale;
  const [q, find] = useState<string>();
  const query = useIncidents(client, scope, { status: selection.status, q });
  const items = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  return <div role="group" aria-label={t("incidentSwitch")} className="grid min-inline-0 gap-3 rounded-xl border border-border bg-field p-4">
    <Find locale={locale} label={t("incidentSearch")} find={find} />
    {items?.length === 0 && <p role="status">{t("noIncidents")}</p>}
    {items && <ul className="grid min-inline-0 gap-2">
      {items.map(item => <li key={item.id} className="flex min-inline-0 flex-wrap items-center gap-2">
        {item.id === selection.incident ? <strong aria-current="true" className="wrap-anywhere"><bdi>{item.name}</bdi> · {t("incidentOpen")}</strong> :
          <Action icon={MapPinned} variant="secondary" label={item.name} onPress={() => { select({ status: selection.status, incident: item.id }); }} />}
        <bdi className="font-mono text-sm text-fg-muted">{item.code}</bdi>
      </li>)}
    </ul>}
    <Controls query={query} locale={locale} pending={<ul className="grid min-inline-0 gap-2">{times(2, index => <li key={index} className="flex min-inline-0 flex-wrap items-center gap-2"><Known icon={MapPinned} name={cycle(index)} /><bdi className="font-mono text-sm text-fg-muted"><Bone size="md" /></bdi></li>)}</ul>} />
  </div>;
}

// Choosing another incident remounts the workspace, which cancels its reads, its stream and its map layers.
export function Switcher(props: Omit<Props, "user">) {
  const [open, toggle] = useState(false);
  return <>
    <Action icon={ArrowLeftRight} variant="secondary" expanded={open} label={props.locale.t("incidentSwitch")} onPress={() => { toggle(!open); }} />
    {open && <Choices {...props} />}
  </>;
}
