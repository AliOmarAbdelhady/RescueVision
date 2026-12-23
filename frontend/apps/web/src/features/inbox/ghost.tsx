import { Bell, BellDot, CheckCheck, MailOpen, MapPinned } from "lucide-react";
import type { ReactNode } from "react";
import { Action, Bone, times } from "@rescuevision/ui";
import { Pending, type Locale } from "../common";
import { Known } from "../ghosts";

export function InboxFrame({ locale, unread = true, select = () => undefined, children }: {
  locale: Locale; unread?: boolean; select?: (unread: boolean) => void; children: ReactNode;
}) {
  const { t } = locale;
  return <section data-panel="" className="grid min-inline-0 gap-3" aria-label={t("notifications")}>
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="me-auto flex items-center gap-3 text-2xl font-semibold tracking-tight"><Bell aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t("notifications")}</h2>
      <div data-segments="" className="flex flex-wrap gap-1">
        <Action icon={BellDot} label={t("unreadOnly")} pressed={unread} variant={unread ? "primary" : "secondary"} onPress={() => { select(true); }} />
        <Action icon={Bell} label={t("allNotifications")} pressed={!unread} variant={unread ? "secondary" : "primary"} onPress={() => { select(false); }} />
      </div>
    </div>
    {children}
  </section>;
}

// A wide page shows the notes in two columns.
export const notes = "divide-y divide-border @5xl:grid @5xl:grid-cols-2 @5xl:gap-x-8 @5xl:divide-y-0 @5xl:*:border-bs @5xl:*:border-border";
export const note = "grid min-inline-0 content-start gap-2 py-4";
// In the unread list every row is unread, so its mark and the button above the rows are known.
export function InboxWait({ locale, unread = true }: { locale: Locale; unread?: boolean }) {
  return <>
    {unread && <Known icon={CheckCheck} label={locale.t("markAllRead")} />}
    <ul className={notes}>{times(3, index => <li key={index} data-unread={unread || undefined} className={note}>
      <p className="text-sm"><Bone size="md" /></p>
      <span className="font-semibold"><Bone words={index % 2 ? 6 : 3} /></span>
      <p><Bone words={index % 2 ? 9 : 8} /></p>
      <p className="text-sm"><Bone size="lg" /></p>
      <div className="flex flex-wrap items-start gap-2"><Known icon={MapPinned} name="md" />{unread && <Known compact icon={MailOpen} />}</div>
    </li>)}</ul>
  </>;
}

export function InboxGhost({ locale }: { locale: Locale }) {
  return <InboxFrame locale={locale}><Pending locale={locale}><InboxWait locale={locale} /></Pending></InboxFrame>;
}
