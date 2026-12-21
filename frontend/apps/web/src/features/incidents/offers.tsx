import { Check, X, MailOpen } from "lucide-react";
import { useState } from "react";
import { intent, offers, type Offer, type Offers } from "@rescuevision/api";
import { Command } from "@rescuevision/ui";
import { fill, Results, useCommand } from "../common";
import type { Locale, Props } from "./manage";

function Row({ api, locale, row, open }: { api: Offers; locale: Locale; row: Offer; open: (incident: string) => void }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const [attempt] = useState(() => intent());
  async function answer(accept: boolean) {
    const receipt = await attempt.send({ accept, version: row.version }, key => api.answer(row, accept, key));
    if (receipt.incident_id) open(receipt.incident_id);
    return t("done");
  }
  return <li className="grid min-inline-0 gap-2 py-3">
    <p>{t(`offer${row.kind}`)}</p>
    <p className="text-sm text-fg-muted">{fill(t("rosterOffered"), { time: new Date(row.invited_at).toLocaleString(locale.locale) })}
      {row.expires_at && " · " + fill(t("rosterUntil"), { time: new Date(row.expires_at).toLocaleString(locale.locale) })}</p>
    <div className="flex flex-wrap items-start gap-2">
      <Command icon={Check} {...command} primary label={t("offerAccept")} run={() => answer(true)} />
      <Command icon={X} {...command} label={t("offerDecline")} run={() => answer(false)} />
    </div>
  </li>;
}

export function OffersPanel({ client, scope, locale, open }: Omit<Props, "user"> & { open: (incident: string) => void }) {
  const { t } = locale;
  const [api] = useState(() => offers(client, scope));
  const query = api.useOffers();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section data-offers={rows?.length === 0 ? "empty" : "open"} aria-label={t("offers")} className="grid min-inline-0 gap-3 rounded-xl border border-border bg-field p-4">
    <h3 className="flex items-center gap-3 text-lg font-semibold"><MailOpen aria-hidden className="block-5 inline-5 shrink-0 text-accent" />{t("offers")}</h3>
    <Results query={query} locale={locale}>
      {rows?.length === 0 && <p role="status" className="text-sm text-fg-muted">{t("offerNone")}</p>}
      <ul className="divide-y divide-border">{rows?.map(row => <Row key={row.id + String(row.version)} api={api} locale={locale} row={row} open={open} />)}</ul>
    </Results>
  </section>;
}
