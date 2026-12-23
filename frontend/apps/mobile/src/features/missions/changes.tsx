import { Activity, Camera, ChevronDown, ChevronUp, CircleCheck, CirclePause, FilePenLine, Hospital, ListChecks, RefreshCw, Trash2, X } from "lucide-react-native";
import { Photo, type CasePhoto } from "../sos/photo";
import { CaseEntry, entry, EntrySummary } from "./entry";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { OutboxError, savedProblem, useFacilities, useIncident, useScopeChanges, type AssistanceCase, type Command,
  type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { Bone, SectionHeading, Action, Skeleton } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { deviceQueue } from "../services";
import { Known } from "../ghosts";
import { report, Status } from "../status";

interface Props {
  photo: CasePhoto; row: AssistanceCase; client: Gateway; user: Profile; scope: Scope;
  locale: ReturnType<typeof language>; saving?: (active: boolean) => void;
}
const categories = ["IMMEDIATE", "DELAYED", "MINOR", "EXPECTANT"] as const;
const transitions = ["EN_ROUTE", "ON_SCENE", "RESCUED", "DECEASED"] as const;
const decision = z.union([entry, z.strictObject({ triage: z.enum(categories) }), z.strictObject({ status: z.enum(transitions) }),
  z.strictObject({ status: z.literal("TRANSPORTED"), transported_to_facility_id: z.uuid() })]);
type Decision = z.infer<typeof decision>;

function operation(change: Decision) {
  if ("triage" in change) return "case.triage";
  if ("status" in change) return "case.status";
  return "event_type" in change ? "case.event" : "case.edit";
}

function saved(command: Command) {
  try {
    const change = decision.parse(JSON.parse(command.body));
    return command.operation === operation(change) ? change : undefined;
  } catch {
    return undefined;
  }
}

function Controls({ photo, row, scope, locale, client, user, saving }: Props) {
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
  const [picture, display] = useState(false);
  const [confirm, choose] = useState<Decision>();
  const item = access.data?.pages[0];
  const writable = access.isSuccess && access.isFetchedAfterMount && !access.isFetching &&
    item?.participation_status === "ACTIVE" && !item.is_historical && item.status !== "CLOSED" && (!row.closed_at || row.status === "RESCUED");
  const rescued = row.status === "RESCUED";
  const facilities = useFacilities(client, scope, rescued && writable);
  const capacityLabel = (value: number | null) => t("facilityAvailable").replace("{count}", value?.toLocaleString(locale.locale) ?? t("UNKNOWN"));
  const destinations = rescued && writable && facilities.isFetchedAfterMount && facilities.isSuccess && !facilities.isFetching
    ? facilities.data.pages.flatMap(page => page.items) : [];
  const triage = !rescued && user.permissions.includes("case.triage") ? categories.filter(value => value !== row.triage) : [];
  const statuses = transitions.filter(value => row.status === "ASSIGNED" ? value === "EN_ROUTE" || value === "ON_SCENE"
    : row.status === "EN_ROUTE" ? value === "ON_SCENE" : row.status === "ON_SCENE" && (value === "RESCUED" || value === "DECEASED"));
  const pending = queue.isSuccess ? queue.data : undefined;
  const review = pending && (pending.state === "review" || pending.state === "expired");
  const code = pending && savedProblem(pending.last_error);
  const change = pending ? saved(pending) : confirm;
  const ready = writable && queue.isSuccess && !queue.isFetching && !busy;
  const waiting = (access.isPending && access.isFetching) || queue.isPending;
  const transport = change && "transported_to_facility_id" in change ? change.transported_to_facility_id : undefined;
  const destination = destinations.find(facility => facility.id === transport);
  const valid = change && ("triage" in change ? triage.includes(change.triage)
    : !("status" in change) ? !rescued : change.status === "TRANSPORTED" ? Boolean(destination) : statuses.includes(change.status));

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
        const key = pending?.id ?? await box.enqueue(actor, operation(change), incident, change, id);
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
  return <View className="gap-3">
    <Status query={access} locale={locale} />
    {queue.isError && <Status query={queue} locale={locale} />}
    {problem && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{problem}</Text>}
    {access.isSuccess && access.isFetchedAfterMount && !access.isFetching && !writable && <Text className="font-sans text-base font-medium text-severity-high">{t("fieldLocked")}</Text>}
    {change && writable && ("triage" in change || "status" in change
      ? <Text className="font-sans text-base text-fg">{t("triage" in change ? change.triage : change.status)}</Text>
      : <EntrySummary locale={locale} item={change} />)}
    {!rescued && waiting && <Skeleton silent label={t("loading")}><View className="gap-3">
      <Known icon={Camera} label={t("casePhotoEvent")} />
      <CaseEntry locale={locale} row={row} choose={choose} />
      {!!triage.length && <SectionHeading icon={Activity} label={t("fieldTriage")} />}
      {triage.map(value => <Known icon={Activity} key={value} label={t(value)} />)}
      {!!statuses.length && <SectionHeading icon={ListChecks} label={t("fieldStatus")} />}
      {statuses.map(value => <Known icon={ListChecks} key={value} label={t(value)} />)}
    </View></Skeleton>}
    {rescued && writable && <>
      <Status query={facilities} locale={locale} pending={<>
        <SectionHeading icon={Hospital} label={t("fieldFacility")} />
        <View className="gap-2 border-bs border-border pbs-3"><Bone size="lg" /><Bone size="xl" type="font-mono text-sm" /><Known icon={Hospital} bone="lg" /></View>
      </>} />
      {facilities.isSuccess && !facilities.isFetching && !destinations.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
      {!pending && !confirm && <SectionHeading icon={Hospital} label={t("fieldFacility")} />}
      {!pending && !confirm && destinations.map(facility => {
        const capacity = capacityLabel(facility.capacity_available);
        return <View key={facility.id} className="gap-2 border-bs border-border pbs-3">
          <Text className="font-sans text-base text-fg">{t(facility.facility_type)} · {capacity}</Text>
          <Text className="font-mono text-sm text-fg">{facility.id}</Text>
          <Action icon={Hospital} variant="secondary" disabled={!ready} label={facility.name}
            onPress={() => { choose({ status: "TRANSPORTED", transported_to_facility_id: facility.id }); }} />
        </View>;
      })}
      {facilities.hasNextPage && !facilities.error && !destination && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={facilities.isFetching}
        onPress={() => { facilities.fetchNextPage().catch(report); }} />}
      {facilities.shifted && !destination && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={facilities.isFetching}
        onPress={() => { facilities.restart().catch(report); }} />}
    </>}
    {transport && <Text className="font-sans text-base text-fg">{destination?.name} · {transport}</Text>}
    {pending ? <>
      <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(pending.state === "queued" ? "sosQueued" : pending.state === "sending"
        ? "sosSending" : pending.state === "expired" ? "sosExpired" : review ? "sosReview" : "sosUnconfirmed")}</Text>
      {code && <Text className="font-sans text-base text-fg">{t(code)}</Text>}
      {!review && valid && <Action icon={RefreshCw} disabled={!ready} label={t("progressRetry")} onPress={() => { submit(); }} />}
      <Action icon={review ? Trash2 : CirclePause} variant="secondary" disabled={busy || pending.state === "sending"} label={t(review ? "fieldRemove" : "fieldHold")}
        onPress={() => { submit(true); }} />
    </> : ready && (confirm ? <>
      <Action icon={CircleCheck} label={t("continueAction")} disabled={!valid} onPress={() => { submit(); }} />
      <Action icon={X} label={t("cancel")} variant="secondary" onPress={() => { choose(undefined); }} />
    </> : <>
      {!rescued && (picture || photo.draft ? <Photo casePhoto={photo} client={client} scope={scope} incident={incident}
        locale={locale} attach={media => {
          photo.stage();
          display(false);
          if (media) choose({ event_type: "PHOTO", media_id: media });
        }} /> : <Action icon={Camera} variant="secondary" label={t("casePhotoEvent")} onPress={() => { display(true); }} />)}
      {!rescued && <CaseEntry locale={locale} row={row} choose={choose} />}
      {!!triage.length && <SectionHeading icon={Activity} label={t("fieldTriage")} />}
      {triage.map(value => <Action icon={Activity} variant="secondary" key={value} label={t(value)} onPress={() => { choose({ triage: value }); }} />)}
      {!!statuses.length && <SectionHeading icon={ListChecks} label={t("fieldStatus")} />}
      {statuses.map(value => <Action icon={ListChecks} variant="secondary" key={value} label={t(value)} onPress={() => { choose({ status: value }); }} />)}
    </>)}
  </View>;
}

export function Changes(props: Props) {
  const [open, toggle] = useState(false);
  return <>
    <Action icon={FilePenLine} expanded={open} variant="secondary" label={props.locale.t(open ? "hideFieldChanges" : "fieldChanges")} onPress={() => { toggle(!open); }} />
    {open && <Controls {...props} />}
  </>;
}
