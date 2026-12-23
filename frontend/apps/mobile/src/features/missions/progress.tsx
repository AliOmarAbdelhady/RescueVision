import { ChevronDown, CircleCheck, CirclePause, Flag, History, RefreshCw, Trash2, Truck, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { missions, OutboxError, savedProblem, useIncident, useScopeChanges, type Gateway, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { SectionHeading, Action, Skeleton, times } from "@rescuevision/ui/native";
import { deviceQueue } from "../services";
import { EntryGhost, Known } from "../ghosts";
import { Status } from "../status";

interface Props {
  client: Gateway; locale: ReturnType<typeof language>; scope: Scope; mission: string;
  incident: string; status: string; refreshing: boolean; saving?: (busy: boolean) => void;
}

function target(body: string) {
  try {
    return z.object({ status: z.enum(["IN_PROGRESS", "COMPLETED"]) }).parse(JSON.parse(body)).status;
  } catch {
    return undefined;
  }
}

function Controls({ client, scope, mission, incident, locale, status, refreshing, saving }: Props) {
  const { t } = locale;
  const entry = (from: string, to: string) => t("historyEntry").replace("{from}", from).replace("{to}", to);
  const { actor } = scope;
  const after = useScopeChanges(scope);
  const access = useIncident(client, scope, incident);
  const history = missions(client, scope, incident).useHistory(mission);
  const queue = useQuery({
    queryKey: [scope, "progress", incident, mission], gcTime: 0, retry: false,
    queryFn: async () => await (await deviceQueue()).progress(actor, incident, mission) ?? null,
  });
  const [busy, lock] = useState(false);
  const [problem, report] = useState("");
  const [confirm, choose] = useState<"IN_PROGRESS" | "COMPLETED">();
  const current = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => { current.current?.abort(); }, []);
  const row = queue.data;
  const item = access.data?.pages[0];
  const writable = item && access.isSuccess && !access.isFetching && !refreshing && !item.is_historical &&
    item.participation_status === "ACTIVE" && item.status !== "CLOSED";
  // While the right to report is read again, the button waits. It does not say that it is closed.
  const checking = access.isFetching || refreshing;
  const next = status === "ASSIGNED" ? "IN_PROGRESS" : status === "IN_PROGRESS" ? "COMPLETED" : undefined;
  const ready = writable && queue.isSuccess && !queue.isFetching && !busy;
  const review = row && (row.state === "review" || row.state === "expired");
  const code = row && savedProblem(row.last_error);
  const pending = row && target(row.body);

  const superseded = row && pending && pending !== next && !refreshing && access.isSuccess && !access.isFetching &&
    (row.state === "queued" || row.state === "unconfirmed");

  async function run(remove = false) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    lock(true);
    saving?.(true);
    report("");
    try {
      const box = await deviceQueue();
      if (controller.signal.aborted) return;
      if (remove && superseded) await box.reviewProgress(actor, incident, mission, row.id);
      else if (remove && review) await box.removeProgress(actor, incident, mission, row.id);
      else if (ready && next && (row ? pending === next : confirm === next)) {
        const id = row?.id ?? await box.enqueue(actor, "mission.status", incident, { status: next, note: null }, mission);
        choose(undefined);
        await box.sendProgress(client, actor, incident, mission, id, controller.signal);
      }
      const updated = await queue.refetch();
      if (!remove && updated.isSuccess && !updated.data) await after();
    } catch (error) {
      report(t(error instanceof OutboxError && error.code === "mission_pending" ? "missionOutstanding" :
        error instanceof OutboxError && error.code === "outbox_full" ? "progressFull" : "progressStorage"));
      await queue.refetch();
    } finally {
      current.current = undefined;
      saving?.(false);
      lock(false);
    }
  }
  function submit(remove = false) {
    run(remove).catch(() => { report(t("progressStorage")); });
  }

  return <View className="gap-3">
    <Status locale={locale} query={access} />
    <SectionHeading icon={History} label={t("history")} />
    <Status locale={locale} query={history} pending={times(2, index => <EntryGhost key={index} />)} />
    {history.isSuccess && !history.data.pages[0]?.items.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
    {history.isSuccess && history.data.pages.flatMap(page => page.items).map(change => {
      const label = entry(t(change.from_status ?? "unset"), t(change.to_status));
      return <View key={change.id} className="gap-1 border-s-2 border-gold/50 ps-3">
        <Text className="font-sans text-base font-semibold text-fg">{label}</Text>
        <Text className="font-sans text-sm text-fg-muted">{new Date(change.changed_at).toLocaleString(locale.locale)}</Text>
      </View>;
    })}
    {history.isSuccess && history.hasNextPage && <Action icon={ChevronDown} variant="quiet" disabled={history.isFetching} label={t("more")}
      onPress={() => { history.fetchNextPage().catch(() => { report(t("errors.unknown")); }); }} />}
    {queue.isPending && next && <Skeleton silent label={t("loading")}>
      <Known icon={Flag} primary label={t(next === "IN_PROGRESS" ? "missionStart" : "missionFinish")} />
    </Skeleton>}
    {queue.isError && <Status locale={locale} query={queue} />}
    {problem !== "" && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{problem}</Text>}
    {((!writable && !checking) || !next) && <Text className="font-sans text-base font-medium text-severity-high">{t("progressLocked")}</Text>}
    {row && <>
      {pending && <Text className="font-sans text-base text-fg">{t(pending)}</Text>}
      <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(row.state === "queued" ? "sosQueued" :
        row.state === "sending" ? "sosSending" : row.state === "expired" ? "sosExpired" : review ? "sosReview" : "sosUnconfirmed")}</Text>
      {code && <Text className="font-sans text-base text-fg">{t(code)}</Text>}
      {superseded && <Action icon={CirclePause} disabled={busy} label={t("progressHold")} onPress={() => { submit(true); }} />}
      {review ? <>
        <Text className="font-sans text-base text-fg">{t("progressReview")}</Text>
        <Action icon={Trash2} disabled={busy} label={t("progressRemove")} onPress={() => { submit(true); }} />
      </> : next && pending === next && <Action icon={RefreshCw} disabled={!ready} label={t("progressRetry")} onPress={() => { submit(); }} />}
    </>}
    {queue.isSuccess && row === null && next && (checking || writable) && (confirm === next ? <>
      <Text className="font-sans text-base text-fg">{t(next)}</Text>
      {next === "IN_PROGRESS" && <Text className="font-sans text-base font-medium text-severity-high">{t("startWarning")}</Text>}
      <Action icon={CircleCheck} disabled={!ready} label={t("continueAction")} onPress={() => { submit(); }} />
      <Action icon={X} disabled={busy} variant="secondary" label={t("cancel")} onPress={() => { choose(undefined); }} />
    </> : <Action icon={Flag} disabled={!ready} label={t(next === "IN_PROGRESS" ? "missionStart" : "missionFinish")} onPress={() => { choose(next); }} />)}
  </View>;
}

export function Progress(props: Props) {
  const [shown, toggle] = useState(false);
  return <View className="gap-3">
    <Action icon={Truck} expanded={shown} variant="secondary" label={props.locale.t(shown ? "hideProgress" : "missionProgress")} onPress={() => { toggle(!shown); }} />
    {shown && <Controls {...props} />}
  </View>;
}
