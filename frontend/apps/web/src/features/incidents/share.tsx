import { Minus, Plus, Share2, UsersRound, X } from "lucide-react";
import { useState } from "react";
import type { Report } from "@rescuevision/api/src/reports";
import { times, Action, Command } from "@rescuevision/ui";
import { Results, useCommand } from "../common";
import type { Decision } from "./report-actions";
import { Known } from "../ghosts";

type Props = Omit<Decision, "rejectRead"> & { act: (write: () => Promise<Report>) => Promise<string> };
export function Share(props: Props) {
  const [open, show] = useState(false);
  return open ? <Recipients {...props} /> : <Action icon={UsersRound} label={props.locale.t("reportChoose")} onPress={() => { show(true); }} />;
}

function Recipients({ api, actor, locale, row, act }: Props) {
  const { t } = locale;
  const query = api.useAgencies(actor);
  const command = useCommand({ api, locale });
  const [ids, set] = useState<string[]>([]);
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items)
    .filter(agency => agency.is_active && !row.shares.includes(agency.id)) : undefined;
  const selected = rows?.filter(agency => ids.includes(agency.id)) ?? [];
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} empty={!rows?.length} pending={times(4, index => <Known key={index} icon={Plus} name="xl" />)}>
    {rows?.map(agency => <Action icon={ids.includes(agency.id) ? Minus : Plus} key={agency.id} variant="secondary"
      label={(ids.includes(agency.id) ? t("reportRemove") + " · " : "") + agency.name + " · " + agency.id}
      disabled={query.isFetching || (!ids.includes(agency.id) && ids.length >= 20)}
      onPress={() => { set(before => before.includes(agency.id) ? before.filter(id => id !== agency.id) :
        before.length < 20 ? [...before, agency.id] : before); }} />)}
    {selected.length > 0 && <h4>{t("reportSelected")}</h4>}
    {selected.map(item => <bdi key={item.id}>{item.name} · {item.id}</bdi>)}
    {ids.length > 0 && ids.length === selected.length && !query.isFetching && <Command icon={Share2} {...command}
      key={JSON.stringify(selected.map(item => [item.id, item.name]))} label={t("reportShare")}
      run={() => act(() => api.share(row, ids))} />}
    {ids.length > 0 && <Action icon={X} variant="secondary" label={t("cancel")} onPress={() => { set([]); }} />}
  </Results>;
}
