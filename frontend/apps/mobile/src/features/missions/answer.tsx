import { CircleCheck, CirclePause, CircleX, Trash2, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { OutboxError, savedProblem, useScopeChanges, type Gateway, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, Field } from "@rescuevision/ui/native";
import { deviceQueue } from "../services";

const reason = z.union([z.literal(""), z.string().trim().min(1).max(300)]);
export function useAnswers(scope: Scope, incident: string, mission: string) {
  return useQuery({
    queryKey: [scope, "answer", incident, mission], retry: false, gcTime: 0,
    queryFn: async () => (await deviceQueue()).savedAnswer(scope.actor, incident, mission),
  });
}

interface Props {
  scope: Scope; client: Gateway; locale: ReturnType<typeof language>; incident: string; mission: string; assignment: string;
  answers: ReturnType<typeof useAnswers>; saving?: (active: boolean) => void; withdrawn?: boolean;
}

export function Answer({ answers, client, scope, locale, mission, incident, assignment, saving, withdrawn }: Props) {
  const { t } = locale;
  const { actor } = scope;
  const after = useScopeChanges(scope);
  const [choice, choose] = useState<"ACCEPTED" | "DECLINED">();
  const [note, write] = useState("");
  const [busy, lock] = useState(false);
  const [result, show] = useState("");
  const current = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => { current.current?.abort(); }, []);
  const saved = answers.data;
  if (saved && saved.assignment !== assignment) return null;
  const row = saved?.command;
  const response = saved?.decision.response ?? choice;
  const review = row?.state === "review" || row?.state === "expired";
  const code = row && savedProblem(row.last_error);
  const disabled = busy || answers.isFetching;

  async function run(action: "send" | "hold" | "remove") {
    if (current.current || !response || disabled) return;
    const parsed = reason.safeParse(note);
    if (!saved && !parsed.success) { show(t("invalidField")); return; }
    const controller = new AbortController();
    current.current = controller;
    lock(true);
    saving?.(true);
    show("");
    try {
      const box = await deviceQueue();
      if (controller.signal.aborted) return;
      if (row && action === "hold") await box.reviewAnswer(actor, incident, mission, assignment, row.id);
      else if (row && action === "remove") await box.removeAnswer(actor, incident, mission, assignment, row.id);
      else if (!withdrawn && !review && action === "send") {
        const body = { response, note: response === "DECLINED" && parsed.data ? parsed.data : null };
        const id = row?.id ?? await box.enqueue(actor, "assignments.respond", incident, body, mission, assignment);
        await box.sendAnswer(client, actor, incident, mission, assignment, id, controller.signal);
      }
      const updated = await answers.refetch();
      if (updated.isSuccess && !updated.data) {
        choose(undefined);
        write("");
        if (action === "send") { show(t("done")); await after(); }
      }
    } catch (error) {
      show(t(error instanceof OutboxError && error.code === "mission_pending" ? "missionOutstanding" : "answerStorage"));
      await answers.refetch();
    } finally {
      current.current = undefined;
      saving?.(false);
      lock(false);
    }
  }
  function submit(action: "send" | "hold" | "remove") {
    run(action).catch(() => { show(t("answerStorage")); });
  }

  if (!response) return <View className="gap-3">
    {result !== "" && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{result}</Text>}
    <Action icon={CircleCheck} label={t("acceptAssignment")} onPress={() => { choose("ACCEPTED"); }} />
    <Action icon={CircleX} variant="secondary" label={t("declineAssignment")} onPress={() => { choose("DECLINED"); }} />
  </View>;
  return <View className="gap-3">
    <Text accessibilityRole="header" className="font-sans text-lg font-semibold text-fg">{t(response === "ACCEPTED" ? "acceptAssignment" : "declineAssignment")}</Text>
    {response === "DECLINED" && <Field label={t("declineNote")} value={saved?.decision.note ?? note}
      readOnly={Boolean(saved) || busy} maxLength={300} onChange={write} />}
    {result !== "" && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{result}</Text>}
    {row && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(row.state === "queued" ? "sosQueued" :
      row.state === "expired" ? "sosExpired" : review ? "sosReview" : "sosUnconfirmed")}</Text>}
    {row?.last_error && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t(code ?? "errors.unknown")}</Text>}
    {!withdrawn && !review && <Action icon={CircleCheck} disabled={disabled} label={t(busy ? "loading" : "continueAction")} onPress={() => { submit("send"); }} />}
    {row ? <>
      <Text className="font-sans text-base text-fg">{t("answerReview")}</Text>
      <Action icon={review ? Trash2 : CirclePause} disabled={disabled} variant="secondary" label={t(review ? "answerRemove" : "answerHold")}
        onPress={() => { submit(review ? "remove" : "hold"); }} />
    </> : <Action icon={X} variant="secondary" disabled={disabled} label={t("cancel")} onPress={() => { choose(undefined); show(""); }} />}
  </View>;
}
