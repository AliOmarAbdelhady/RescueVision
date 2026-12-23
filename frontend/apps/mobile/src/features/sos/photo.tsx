import { Camera, Paperclip, RefreshCw, Trash2 } from "lucide-react-native";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import type { CitizenSession, Gateway, PhotoDraft, Scope, StaffMedia } from "@rescuevision/api";
import { rejection, type language } from "@rescuevision/i18n";
import { Action, Bone } from "@rescuevision/ui/native";
import { helpPhotoService, photoService } from "../services";
import { message, Status } from "../status";

type Locale = ReturnType<typeof language>;
export interface CasePhoto {
  draft?: PhotoDraft;
  stage: (draft?: PhotoDraft) => void;
}
type Props = { locale: Locale; attach: (id?: string) => void } & (
  { client: Gateway; scope: Scope; incident: string; casePhoto?: CasePhoto; purpose?: "SOS_PHOTO" | "CASE_PHOTO" | "HAZARD_PHOTO" } | { requests: ReturnType<CitizenSession["requests"]>; paused: boolean }
);
const states = {
  PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired",
} as const;

function Verification(props: Props & {
  api: Pick<StaffMedia, "useStatus">; draft: PhotoDraft; id: string; retry: () => void;
}) {
  const { api, draft, id, retry, attach, locale } = props;
  const [active, foreground] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => { foreground(state === "active"); });
    return () => { subscription.remove(); };
  }, []);
  const enabled = active && !("requests" in props && props.paused);
  const query = api.useStatus(id, enabled);
  const row = query.isSuccess && !query.isFetching && enabled ? query.data : undefined;
  const purpose = "requests" in props ? undefined : (props.purpose ?? (props.casePhoto ? "CASE_PHOTO" : "SOS_PHOTO"));
  const accepted = row && ("requests" in props ? draft.accepted(row) :
    draft.accepted(row, props.scope.actor, props.incident, purpose));
  return <>
    <Status query={query} locale={locale} pending={<Bone size="md" />} />
    {row && <Text className="font-sans text-base text-fg">{locale.t(states[row.status])}</Text>}
    {row?.status === "REJECTED" && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{rejection(locale.t, row.reject_code)}</Text>}
    {row?.status === "PENDING" && <Action icon={RefreshCw} label={locale.t("retry")} onPress={retry} />}
    {accepted && <Action icon={Paperclip} label={locale.t("requests" in props ? "helpPhotoAttach" : props.casePhoto ? "casePhotoAttach" : purpose === "HAZARD_PHOTO" ? "helpPhotoAttach" : "sosPhotoAttach")} onPress={() => { attach(accepted); }} />}
  </>;
}

export function Photo(props: Props) {
  const { locale } = props;
  const { t } = locale;
  const staged = "casePhoto" in props ? props.casePhoto : undefined;
  const purpose = "requests" in props ? undefined : (props.purpose ?? (staged ? "CASE_PHOTO" : "SOS_PHOTO"));
  const [service] = useState(() => "requests" in props ? helpPhotoService(props.requests) :
    photoService(props.client, props.scope, props.incident, purpose));
  const paused = useRef(false);
  useLayoutEffect(() => { paused.current = "requests" in props && props.paused; }, [props]);
  const [draft, save] = useState<PhotoDraft | undefined>(staged?.draft);
  const [error, fail] = useState<string>();
  const [busy, lock] = useState(false);
  const removed = useRef(false);
  const running = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => { running.current?.abort(); }, []);
  if (!service) return <Text className="font-sans text-base text-fg">{t("uploadOrigin")}</Text>;
  const id = draft?.id();
  async function start() {
    if (!service || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    lock(true);
    fail(undefined);
    try {
      const next = draft ?? await service.pick();
      if (!next || removed.current) return;
      if (!draft) staged?.stage(next);
      if (controller.signal.aborted) return;
      save(next);
      if (!paused.current && (!staged || (AppState.currentState !== "background" && AppState.currentState !== "inactive"))) await next.transfer(controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) fail(reason instanceof RangeError ? t("sosPhotoInvalid") : message(locale, reason));
    } finally {
      if (!controller.signal.aborted) { running.current = undefined; lock(false); }
    }
  }
  const retry = () => { start().catch(() => { fail(t("errors.unknown")); }); };
  return <View className="gap-3 border-bs border-border pbs-4">
    <Text className="font-sans text-base text-fg">{t(staged ? "casePhotoHelp" : "sosPhotoHelp")}</Text>
    {error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{error}</Text>}
    {busy ? <Text className="font-sans text-sm text-fg-muted">{t("loading")}</Text> : draft && id ?
      <Verification {...props} api={service.api} draft={draft} id={id} retry={retry} /> :
      <Action icon={Camera} variant="secondary" label={t(draft ? error ? "retry" : "helpPhotoResume" : "sosPhotoPick")} onPress={retry} />}
    {(draft !== undefined || busy) && <Action icon={Trash2} variant="secondary" label={t("sosPhotoRemove")} onPress={() => { removed.current = true; running.current?.abort(); props.attach(); }} />}
  </View>;
}
