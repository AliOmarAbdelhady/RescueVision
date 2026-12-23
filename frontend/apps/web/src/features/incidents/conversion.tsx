import { coordinates } from "@rescuevision/i18n";
import { Check, Pencil, ScanSearch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError, type Cases, type components } from "@rescuevision/api";
import type { Evidence } from "@rescuevision/api/src/imagery";
import { Action, Command } from "@rescuevision/ui";
import { describe, fill, Results, useCommand } from "../common";
import { count } from "./case-correction";
import { CaseSummary } from "./cases";
import type { Locale } from "./manage";
import { DetailWait } from "./shelf-ghosts";

type Track = components["schemas"]["TrackDetail"];
interface Props {
  api: Evidence; compare: Cases; locale: Locale; row: Track;
  refresh: () => Promise<{ isSuccess: boolean; data?: Track }>;
}
export function snapshot(row: Track) {
  return JSON.stringify([row.id, row.last_seen_at, row.last_position, row.last_position_error_m,
    row.detection_ids, row.path, row.nearby_request_ids, row.movement_state]);
}

export function Conversion(props: Props) {
  const [open, show] = useState(false);
  return open ? <Compare {...props} /> :
    <Action icon={ScanSearch} label={props.locale.t("trackCheck")} onPress={() => { show(true); }} />;
}

function Compare({ api, compare, locale, row, refresh }: Props) {
  const { t } = locale;
  const query = compare.useCases(false);
  const command = useCommand({ api: compare, locale });
  const [override, reconsider] = useState<number>();
  const [created, finish] = useState<string>();
  const [error, report] = useState<string>();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const rows = query.isSuccess && query.isFetchedAfterMount ? query.data.pages.flatMap(page => page.items) : undefined;
  const linked = rows?.some(item => item.track_id === row.id);
  async function submit(people: number) {
    try {
      const current = await refresh();
      if (!mounted.current || !current.isSuccess || !current.data || current.data.is_outdated ||
        current.data.age_seconds >= 300 || snapshot(current.data) !== snapshot(row)) throw new ApiError(0);
      const receipt = await api.convert(row.id, people, override !== undefined);
      finish(receipt.case_id);
      return t("done");
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "case_track_conflict" && override === undefined) {
        reconsider(people);
        await query.refetch();
      } else report(describe(locale, cause).message);
      throw cause;
    }
  }
  if (created) return <p role="status">{t("VERIFIED")} · <bdi>{created}</bdi></p>;
  if (error) return <p role="alert">{error}</p>;
  return <Results held={query.isSuccess && !query.isFetchedAfterMount} query={query} locale={locale} pending={<DetailWait lines={["lg", "xl", "lg"]} />}>
    {rows?.length === 0 && <p>{t("noRecords")}</p>}
    {rows?.map(item => <article key={item.id}>
      <bdi>{item.code} · {coordinates(locale, item.location)}</bdi>
      <CaseSummary row={item} locale={locale} />
    </article>)}
    {linked && <p role="alert">{t("trackLinked")}</p>}
    {rows && !linked && !query.hasNextPage && !query.isFetching && (override === undefined ?
      <Command icon={Check} {...command} label={t("trackConfirm")} inputs={[
        { key: "people_count", label: t("casePeople"), limit: 3, schema: count },
      ]} run={values => submit(count.parse(values.people_count))} /> :
      <>
        <p role="alert">{t("errors.case_track_conflict")}</p>
        <p>{t("trackConflict")}</p>
        <p>{fill(t("caseCount"), { count: override.toLocaleString(locale.locale) })}</p>
        {rows.some(item => !item.closed_at) && <Command icon={Pencil} key="override" {...command} label={t("trackOverride")}
          inputs={[]} run={() => submit(override)} />}
      </>)}
  </Results>;
}
