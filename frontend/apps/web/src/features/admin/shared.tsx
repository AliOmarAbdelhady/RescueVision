import { useState, type ReactNode } from "react";
import { z } from "zod";
import { ApiError, type Directory, type Profile } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui";

export interface AdminProps {
  api: Directory;
  user: Profile;
  locale: ReturnType<typeof language>;
}

interface Query {
  dataUpdatedAt: number;
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  refetch: () => Promise<unknown>;
  hasNextPage?: boolean;
  fetchNextPage?: () => Promise<unknown>;
}

export function describe(locale: AdminProps["locale"], error: unknown) {
  return locale.t(error instanceof ApiError ? error.key : "errors.unknown");
}

export function useCommand({ api, locale }: AdminProps) {
  return { locale, after: api.useChanges(), describe: (error: unknown) => describe(locale, error) };
}

export function Results({ locale, query, empty, children }: {
  locale: AdminProps["locale"]; query: Query; empty?: boolean; children: ReactNode;
}) {
  const { t } = locale;
  const [failure, fail] = useState(false);
  if (query.isPending) return <p role="status">{t("loading")}</p>;
  const stamp = t("updated").replace("{time}", new Date(query.dataUpdatedAt).toLocaleString(locale.locale));
  function run(action: () => Promise<unknown>) {
    fail(false);
    action().catch(() => { fail(true); });
  }
  return <div className="grid min-inline-0 gap-3">
    {query.dataUpdatedAt > 0 && <p className="text-sm text-fg-muted">{stamp}</p>}
    {failure || query.error ? <div role="alert">
      {query.dataUpdatedAt > 0 && <p>{t("stale")}</p>}
      {describe(locale, query.error)}
    </div> : empty ? <p role="status">{t("noRecords")}</p> : children}
    {query.hasNextPage && !query.error && query.fetchNextPage && <Action label={t("more")}
      disabled={query.isFetching} onPress={() => { if (query.fetchNextPage) run(query.fetchNextPage); }} />}
    <Action variant="secondary" label={t(query.error ? "retry" : "refresh")}
      disabled={query.isFetching} onPress={() => { run(query.refetch); }} />
  </div>;
}

export function nameInput(label: string, initial?: string) {
  return { key: "name", label, initial, limit: 120, schema: z.string().trim().min(1).max(120) };
}

export function value(values: Record<string, string>, key: string) {
  return z.string().trim().min(1).parse(values[key]);
}
