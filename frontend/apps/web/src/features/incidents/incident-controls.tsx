import { ListPlus, RefreshCw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ApiError, type useIncident, type useIncidents, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { moment, type language } from "@rescuevision/i18n";
import { Skeleton, Action } from "@rescuevision/ui";
import { FooterGhost } from "../common";
import type { Selection } from "./search";

export interface Props {
  client: Gateway;
  locale: ReturnType<typeof language>;
  scope: Scope;
  user: Profile;
  selection: Selection;
  select: (selection: Selection) => void;
}

type Pages = ReturnType<typeof useIncident> | ReturnType<typeof useIncidents>;
export function Controls({ query, locale, pending }: { query: Pages; locale: Props["locale"]; pending: ReactNode }) {
  const { t } = locale;
  const [failed, setFailed] = useState(false);
  function run(promise: Promise<unknown>) {
    setFailed(false);
    promise.catch(() => { setFailed(true); });
  }
  if (query.isPending) return query.isFetching ? <><Skeleton label={t("loading")}>{pending}</Skeleton><FooterGhost locale={locale} /></> : null;
  const error = query.error;
  const hidden = error instanceof ApiError && [401, 403, 404].includes(error.status);
  const stamp = t("updated").replace("{time}", moment(locale, query.dataUpdatedAt));
  return <>
    {query.isFetchingNextPage && !error && <div data-next=""><Skeleton label={t("loading")}>{pending}</Skeleton></div>}
    <div data-footer="" className="flex flex-wrap items-center justify-end gap-2 border-bs border-border pbs-3">
      {query.dataUpdatedAt > 0 && !hidden && <p className="me-auto text-sm text-fg-muted tabular-nums">{stamp}</p>}
      {(failed || error) && <p role="alert">{hidden ? t("noAccess") : query.data ? t("stale") : t("errors.unknown")}
        {error instanceof ApiError && <span> {t(error.key)}</span>}
      </p>}
      <Action icon={RefreshCw} compact={!error} variant="secondary" label={t(error ? "retry" : "refresh")} disabled={query.isFetching}
        onPress={() => { run(query.refetch()); }} />
      {!error && query.hasNextPage && <Action icon={ListPlus} label={t("more")} disabled={query.isFetching}
        onPress={() => { run(query.fetchNextPage()); }} />}
    </div></>;
}
