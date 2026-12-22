import { UserRoundPen, X } from "lucide-react-native";
import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useNativeVariable } from "react-native-css/native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Profile, StaffSession } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, RecoveryBoundary } from "@rescuevision/ui/native";
import { ProfileAvatar, ProfileEditor } from "../profile";

interface Props {
  user: Profile; session: StaffSession; locale: ReturnType<typeof language>;
  editable: boolean; hidden: boolean; complete: (next: Profile | null) => void;
}

export function Identity({ user, session, locale, editable, hidden, complete }: Props) {
  const { t } = locale;
  const [editing, edit] = useState(false);
  const [busy, lock] = useState(false);
  const accent = useNativeVariable("--rs-accent");
  const close = () => { if (!busy) edit(false); };
  return <>
    <View className="flex-row items-center gap-3">
      {editable && <ProfileAvatar locale={locale} user={user} />}
      <View className="flex-1 gap-1">
        <Text className="font-sans text-xl font-semibold text-fg">{user.full_name}</Text>
        {user.agency && <Text className="font-sans text-sm font-medium text-fg-muted">{user.agency.name}</Text>}
      </View>
      {editable && <Pressable accessibilityRole="button" accessibilityLabel={t("edit")} onPress={() => { edit(true); }}
        className="min-block-14 min-inline-14 items-center justify-center rounded-full border border-accent/30 bg-field/80 active:opacity-60">
        <UserRoundPen accessible={false} color={typeof accent === "string" ? accent : undefined} />
      </Pressable>}
    </View>
    {editable && editing && <Modal visible animationType="none" onRequestClose={close}>
      <SafeAreaView className="flex-1 bg-surface">
        <View className="flex-row flex-wrap items-center justify-between gap-2 border-be border-border px-4 py-2">
          <Text accessibilityRole="header" className="font-sans text-2xl font-semibold text-fg">{t("edit")}</Text>
          <Action icon={X} variant="quiet" label={t("fieldProfileClose")} disabled={busy} onPress={close} />
        </View>
        <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" className="flex-1 px-4"
          contentContainerClassName="gap-4 py-4" accessibilityElementsHidden={hidden}>
          <View className={hidden ? "hidden" : "gap-4"}>
            <RecoveryBoundary locale={locale}>
              <ProfileEditor session={session} user={user} locale={locale} complete={complete} lock={lock} />
            </RecoveryBoundary>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}
