import { reloadAsync, useUpdates } from "expo-updates";
import { Download } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Action } from "@rescuevision/ui/native";
import type { language } from "@rescuevision/i18n";
import { report } from "./status";

// A downloaded update waits for the next start. Offer it now, and never restart over unsaved field work.
export function UpdateNotice({ locale }: { locale: ReturnType<typeof language> }) {
  const { isUpdatePending } = useUpdates();
  const [busy, lock] = useState(false);
  if (!isUpdatePending) return null;
  return <View className="mx-3 mbe-2">
    <Action icon={Download} variant="secondary" disabled={busy} label={locale.t(busy ? "loading" : "updateReady")} onPress={() => {
      lock(true);
      reloadAsync().catch((cause: unknown) => { lock(false); report(cause); });
    }} />
  </View>;
}
