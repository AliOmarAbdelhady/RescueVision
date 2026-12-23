import { ChevronDown, ChevronUp, CircleCheck, CircleX, MailOpen, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { intent, offers, type Gateway, type Offer, type Offers, type Profile, type Scope } from "@rescuevision/api";
import type { language } from "@rescuevision/i18n";
import { Action, FieldPanel, SectionHeading } from "@rescuevision/ui/native";
import { SentenceGhost } from "../ghosts";
import { message, report, Status } from "../status";

type Locale = ReturnType<typeof language>;
interface Props { client: Gateway; locale: Locale; user: Profile }

function Row({ api, locale, row }: { api: Offers; locale: Locale; row: Offer }) {
  const { t } = locale;
  const after = api.useChanges();
  const [attempt] = useState(() => intent());
  const [choice, choose] = useState<boolean>();
  const [busy, wait] = useState(false);
  const [failure, fail] = useState<string>();
  const time = (key: "rosterOffered" | "rosterUntil", at: string) => t(key).replace("{time}", new Date(at).toLocaleString(locale.locale));
  function answer(accept: boolean) {
    wait(true);
    fail(undefined);
    attempt.send({ accept, version: row.version }, key => api.answer(row, accept, key)).then(() => after())
      .catch((error: unknown) => { fail(message(locale, error)); choose(undefined); })
      .finally(() => { wait(false); });
  }
  return <FieldPanel motif="reports">
    <Text className="font-sans text-base font-semibold text-fg">{t(`offer${row.kind}`)}</Text>
    <Text className="font-sans text-sm text-fg-muted">{time("rosterOffered", row.invited_at)}</Text>
    {row.expires_at && <Text className="font-sans text-sm text-fg-muted">{time("rosterUntil", row.expires_at)}</Text>}
    {failure && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{failure}</Text>}
    {choice === undefined ? <>
      <Action icon={CircleCheck} label={t("offerAccept")} onPress={() => { choose(true); }} />
      <Action icon={CircleX} variant="secondary" label={t("offerDecline")} onPress={() => { choose(false); }} />
    </> : <>
      <Text className="font-sans text-base font-semibold text-fg">{t(choice ? "offerAccept" : "offerDecline")}</Text>
      <Action icon={CircleCheck} disabled={busy} label={t(busy ? "loading" : "continueAction")} onPress={() => { answer(choice); }} />
      <Action icon={X} variant="secondary" disabled={busy} label={t("cancel")} onPress={() => { choose(undefined); }} />
    </>}
  </FieldPanel>;
}

// The account inbox of access offers. Opening the app again refreshes it.
export function OffersPanel({ client, user, locale }: Props) {
  const { t } = locale;
  const [scope] = useState<Scope>(() => ({ channel: "mobile", actor: user.id, agency: user.agency?.id }));
  const [api] = useState(() => offers(client, scope));
  const query = api.useOffers();
  const { refetch } = query;
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") refetch().catch(report);
    });
    return () => { subscription.remove(); };
  }, [refetch]);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : [];
  return <View className="gap-3">
    <FieldPanel motif="reports">
    <SectionHeading icon={MailOpen} label={t("offers")} />
    <Status locale={locale} query={query} pending={<SentenceGhost tight />} />
    {query.isSuccess && !rows.length && <Text className="py-2 text-center font-sans text-base text-fg-muted">{t("offerNone")}</Text>}
    </FieldPanel>
    {rows.map(row => <Row key={row.id + String(row.version)} api={api} locale={locale} row={row} />)}
    {query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={query.isFetching} onPress={() => { query.restart().catch(report); }} />}
    {query.hasNextPage && !query.error && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching} onPress={() => { query.fetchNextPage().catch(report); }} />}
  </View>;
}
