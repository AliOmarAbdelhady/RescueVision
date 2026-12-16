import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { OutboxError, savedProblem, useIncident, useScopeChanges, type AssistanceCase, type Command,
  type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { deviceQueue } from "../services";
import { Status } from "../status";

interface Props {
  row: AssistanceCase; client: Gateway; user: Profile; scope: Scope;
  locale: ReturnType<typeof language>; saving?: (active: boolean) => void;
}
const categories = ["IMMEDIATE", "DELAYED", "MINOR", "EXPECTANT"] as const;
const transitions = ["EN_ROUTE", "ON_SCENE", "RESCUED", "DECEASED"] as const;
const decision = z.union([z.strictObject({ triage: z.enum(categories) }), z.strictObject({ status: z.enum(transitions) })]);
type Decision = z.infer<typeof decision>;

function saved(command: Command) {
  try {
    const change = decision.parse(JSON.parse(command.body));
    return command.operation === ("triage" in change ? "case.triage" : "case.status") ? change : undefined;
  } catch {
    return undefined;
  }
}

function Controls({ row, scope, locale, client, user, saving }: Props) {
  const { t } = locale;
  const { actor } = scope;
  const { id, incident_id: incident } = row;
  const after = useScopeChanges(scope);
  const access = useIncident(client, scope, incident);
  const queue = useQuery({ queryKey: [scope, "caseHead", incident, id], retry: false, gcTime: 0,
    queryFn: async () => await (await deviceQueue()).caseHead(actor, incident, id) ?? null });
  const current = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => { current.current?.abort(); }, []);
  const [busy, lock] = useState(false);
  const [problem, fail] = useState("");
  const [confirm, choose] = useState<Decision>();
  const item = access.data?.pages[0];
  const writable = access.isSuccess && access.isFetchedAfterMount && !access.isFetching &&
    item?.participation_status === "ACTIVE" && !item.is_historical && item.status !== "CLOSED" && !row.closed_at;
  const triage = user.permissions.includes("case.triage") ? categories.filter(value => value !== row.triage) : [];
  const statuses = transitions.filter(value => row.status === "ASSIGNED" ? value === "EN_ROUTE" || value === "ON_SCENE"
    : row.status === "EN_ROUTE" ? value === "ON_SCENE" : row.status === "ON_SCENE" && (value === "RESCUED" || value === "DECEASED"));
  const pending = queue.isSuccess ? queue.data : undefined;
  const review = pending && (pending.state === "review" || pending.state === "expired");
  const code = pending && savedProblem(pending.last_error);
  const change = pending ? saved(pending) : confirm;
  const ready = writable && queue.isSuccess && !queue.isFetching && !busy;
  const valid = change && ("triage" in change ? triage.includes(change.triage) : statuses.includes(change.status));

  async function run(cleanup: boolean) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    saving?.(true);
    lock(true);
    fail("");
    try {
      const box = await deviceQueue();
      if (controller.signal.aborted) return;
      if (cleanup && pending) {
        if (review) await box.removeCase(actor, incident, id, pending.id);
        else await box.reviewCase(actor, incident, id, pending.id);
      } else if (ready && change && valid) {
        const key = pending?.id ?? await box.enqueue(actor, "triage" in change ? "case.triage" : "case.status", incident, change, id);
        choose(undefined);
        await box.sendCase(client, actor, incident, id, key, controller.signal);
      }
      const result = await queue.refetch();
      if (!cleanup && result.isSuccess && !result.data) await after();
    } catch (error) {
      fail(t(error instanceof OutboxError && error.code === "outbox_full" ? "progressFull" : "fieldStorage"));
      await queue.refetch();
    } finally {
      current.current = undefined;
      saving?.(false);
      lock(false);
    }
  }
  const submit = (cleanup = false) => { run(cleanup).catch(() => { fail(t("fieldStorage")); }); };
  return <View className="gap-2">
    <Status query={access} locale={locale} />
    {queue.isError && <Status query={queue} locale={locale} />}
    {problem && <Text accessibilityRole="alert" className="text-fg">{problem}</Text>}
    {access.isSuccess && access.isFetchedAfterMount && !access.isFetching && !writable && <Text className="text-fg">{t("fieldLocked")}</Text>}
    {change && <Text className="text-fg">{t("triage" in change ? change.triage : change.status)}</Text>}
    {pending ? <>
      <Text accessibilityRole="alert" className="text-fg">{t(pending.state === "queued" ? "sosQueued" : pending.state === "sending"
        ? "sosSending" : pending.state === "expired" ? "sosExpired" : review ? "sosReview" : "sosUnconfirmed")}</Text>
      {code && <Text className="text-fg">{t(code)}</Text>}
      {!review && valid && <Action disabled={!ready} label={t("progressRetry")} onPress={() => { submit(); }} />}
      <Action variant="secondary" disabled={busy || pending.state === "sending"} label={t(review ? "fieldRemove" : "fieldHold")}
        onPress={() => { submit(true); }} />
    </> : ready && (confirm ? <>
      <Action label={t("continueAction")} disabled={!valid} onPress={() => { submit(); }} />
      <Action label={t("cancel")} variant="secondary" onPress={() => { choose(undefined); }} />
    </> : <>
      {!!triage.length && <Text className="text-fg">{t("fieldTriage")}</Text>}
      {triage.map(value => <Action key={value} label={t(value)} onPress={() => { choose({ triage: value }); }} />)}
      {!!statuses.length && <Text className="text-fg">{t("fieldStatus")}</Text>}
      {statuses.map(value => <Action key={value} label={t(value)} onPress={() => { choose({ status: value }); }} />)}
    </>)}
  </View>;
}

export function Changes(props: Props) {
  const [open, toggle] = useState(false);
  return <>
    <Action variant="secondary" label={props.locale.t(open ? "hideFieldChanges" : "fieldChanges")} onPress={() => { toggle(!open); }} />
    {open && <Controls {...props} />}
  </>;
}
