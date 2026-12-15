import { useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import type { Gateway, PhotoDraft, Scope, StaffMedia } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui/native";
import { photoService } from "../services";
import { message, Status } from "../status";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; scope: Scope; incident: string; locale: Locale; attach: (id?: string) => void }
const states = {
  PENDING: "uploadPending", UPLOADED: "uploadReceived", VERIFYING: "uploadChecking",
  ACCEPTED: "uploadAccepted", REJECTED: "uploadRejected", EXPIRED: "uploadExpired",
} as const;

function Verification({ api, draft, id, retry, scope, incident, attach, locale }: Props & {
  api: StaffMedia; draft: PhotoDraft; id: string; retry: () => void;
}) {
  const [active, foreground] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => { foreground(state === "active"); });
    return () => { subscription.remove(); };
  }, []);
  const query = api.useStatus(id, active);
  const row = query.isSuccess && !query.isFetching && active ? query.data : undefined;
  const accepted = row && draft.accepted(row, scope.actor, incident, "SOS_PHOTO");
  return <>
    <Status query={query} locale={locale} />
    {row && <Text className="text-fg">{locale.t(states[row.status])}</Text>}
    {row?.status === "REJECTED" && <Text accessibilityRole="alert" className="text-fg">{row.reject_code}</Text>}
    {row?.status === "PENDING" && <Action label={locale.t("retry")} onPress={retry} />}
    {accepted && <Action label={locale.t("sosPhotoAttach")} onPress={() => { attach(accepted); }} />}
  </>;
}

export function Photo(props: Props) {
  const { locale, scope, incident, client } = props;
  const { t } = locale;
  const [service] = useState(() => photoService(client, scope, incident));
  const [draft, save] = useState<PhotoDraft>();
  const [error, fail] = useState<string>();
  const [busy, lock] = useState(false);
  const running = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => { running.current?.abort(); }, []);
  if (!service) return <Text className="text-fg">{t("uploadOrigin")}</Text>;
  const id = draft?.id();
  async function start() {
    if (!service || running.current) return;
    const controller = new AbortController();
    running.current = controller;
    lock(true);
    fail(undefined);
    try {
      const next = draft ?? await service.pick();
      if (!next || controller.signal.aborted) return;
      save(next);
      await next.transfer(controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) fail(reason instanceof RangeError ? t("sosPhotoInvalid") : message(locale, reason));
    } finally {
      if (!controller.signal.aborted) { running.current = undefined; lock(false); }
    }
  }
  const retry = () => { start().catch(() => { fail(t("errors.unknown")); }); };
  return <View className="gap-2">
    <Text className="text-fg">{t("sosPhotoHelp")}</Text>
    {error && <Text accessibilityRole="alert" className="text-fg">{error}</Text>}
    {busy ? <Text className="text-fg">{t("loading")}</Text> : draft && id ?
      <Verification {...props} api={service.api} draft={draft} id={id} retry={retry} /> :
      <Action variant="secondary" label={t(draft ? "retry" : "sosPhotoPick")} onPress={retry} />}
    {(draft !== undefined || busy) && <Action variant="secondary" label={t("sosPhotoRemove")} onPress={() => { props.attach(); }} />}
  </View>;
}
