import { ArrowLeft, Camera } from "lucide-react";
import type { Profile } from "@rescuevision/api";
import { Action, Bone } from "@rescuevision/ui";
import { roleLabel, type Locale } from "../common";
import { Avatar } from "./avatar";

// The head of the profile page. The person is known; only the code of the photo tools is on the way.
export function ProfileWait({ user, locale }: { user: Profile; locale: Locale }) {
  const { t } = locale;
  return <div className="col-span-full grid min-inline-0 gap-5">
    <span className="inline-flex min-block-11 items-center justify-self-start gap-2 text-sm font-semibold text-accent"><ArrowLeft aria-hidden className="block-4 inline-4 rtl:rotate-180" />{t("profileReturn")}</span>
    <div className="flex min-inline-0 flex-col items-start gap-5 sm:flex-row sm:flex-wrap sm:items-center">
      <Avatar user={user} large />
      <div className="grid min-inline-0 gap-2 sm:flex-1">
        <bdi className="text-2xl font-semibold tracking-tight">{user.full_name}</bdi>
        <span className="text-sm font-semibold text-gold">{roleLabel(t, user.role_code)}</span>
        <p className="text-sm"><Bone size="md" /></p>
      </div>
      <div className="grid gap-2"><Action icon={Camera} variant="secondary" label={t("profileChoose")} onPress={() => undefined} /><p className="text-sm text-fg-muted">{t("profileSessionWeb")}</p></div>
    </div>
  </div>;
}
