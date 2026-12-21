import { ListPlus, RefreshCw, Inbox } from "lucide-react";
import { useState, type ReactNode } from "react";
import { z } from "zod";
import { ApiError, type Directory, type Profile } from "@rescuevision/api";
import { fill, moment, type language } from "@rescuevision/i18n";
import { Action, type Failure, type Input } from "@rescuevision/ui";

export interface AdminProps {
  api: Directory;
  user: Profile;
  locale: ReturnType<typeof language>;
}
type Locale = AdminProps["locale"];

const roleCodes = ["PLATFORM_ADMIN", "AGENCY_ADMIN", "COMMANDER", "ANALYST", "FIELD_RESPONDER"] as const;
function known(code: string): code is typeof roleCodes[number] {
  return (roleCodes as readonly string[]).includes(code);
}
export function roleLabel(t: Locale["t"], code: string, name = code) {
  return known(code) ? t(code) : name;
}

// Mirrors the server's manages() for presentation only; the server still decides (W12).
export function manages(user: Profile, person: { agency_id: string | null; role_code: string }) {
  if (user.role_code === "PLATFORM_ADMIN") return true;
  return user.permissions.includes("user.manage") && user.agency !== null &&
    person.agency_id === user.agency.id && person.role_code !== "PLATFORM_ADMIN";
}

const denials: readonly number[] = [401, 403, 404];
export function describe(locale: Locale, error: unknown, keys: string[] = []): Failure {
  const { t } = locale;
  if (!(error instanceof ApiError)) return { message: t("errors.unknown") };
  const seconds = Math.ceil((error.retryAfterMs ?? 0) / 1000);
  const wait = seconds > 0 ? " " + t("retryIn").replace("{seconds}", seconds.toLocaleString(locale.locale)) : "";
  const fields = Object.fromEntries([...error.validationFor(keys).fields.keys()].map(key => [key, t("invalidField")]));
  return { message: t(error.key) + wait, fields };
}

export function useCommand({ api, locale }: { api: { useChanges: () => () => Promise<void> }; locale: Locale }) {
  return { locale, after: api.useChanges(), describe: (error: unknown, keys: string[]) => describe(locale, error, keys) };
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

export function Results({ locale, query, empty, children }: {
  locale: Locale; query: Query; empty?: boolean; children: ReactNode;
}) {
  const { t } = locale;
  const [failure, fail] = useState(false);
  if (query.isPending && !query.error) return <p data-pending="" role="status">{t("loading")}</p>;
  const { error } = query;
  const denied = error instanceof ApiError && denials.includes(error.status);
  const stale = Boolean(error) && !denied && query.dataUpdatedAt > 0;
  const stamp = t("updated").replace("{time}", moment(locale, query.dataUpdatedAt));
  function run(action: () => Promise<unknown>) {
    fail(false);
    action().catch(() => { fail(true); });
  }
  return <div data-results="" className="@container grid min-inline-0 content-start gap-3 wrap-anywhere">
    {(error !== null || failure) && <div role="alert">
      {stale && <p>{t("stale")}</p>}
      {describe(locale, error).message}
    </div>}
    {!denied && (!error || stale) && (empty ? <p role="status" className="flex items-center justify-center gap-2 border-bs border-border py-4 text-center text-sm text-fg-muted"><Inbox aria-hidden className="block-5 inline-5 shrink-0" />{t("noRecords")}</p> : children)}
    <div data-footer="" className="flex flex-wrap items-center justify-end gap-2 border-bs border-border pbs-3">
      {query.dataUpdatedAt > 0 && !denied && <p className="me-auto text-sm text-fg-muted tabular-nums">{stamp}</p>}
      {query.hasNextPage && !error && query.fetchNextPage && <Action icon={ListPlus} label={t("more")}
        disabled={query.isFetching} onPress={() => { if (query.fetchNextPage) run(query.fetchNextPage); }} />}
      <Action icon={RefreshCw} compact={!error} variant="secondary" label={t(error ? "retry" : "refresh")}
        disabled={query.isFetching} onPress={() => { run(query.refetch); }} />
    </div>
  </div>;
}

// A section title with its actions beside it. An opened form takes the full row below (workspace.css).
export function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
    <h3 className="me-auto text-xl">{title}</h3>
    {children}
  </div>;
}

export function text(key: string, label: string, initial = "", limit = 120): Input {
  return { key, label, initial, limit, schema: z.string().trim().min(1).max(limit) };
}

export { fill };

// Accept Arabic-Indic digits as typed and send ASCII on the wire.
export function ascii(input: string | undefined) {
  return (input ?? "").replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660));
}

export function value(values: Record<string, string>, key: string) {
  return z.string().trim().min(1).parse(values[key]);
}
