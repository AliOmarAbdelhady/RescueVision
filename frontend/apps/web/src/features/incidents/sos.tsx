import { Check, CircleCheck } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { lifecycle, sos, type SosAlert } from "@rescuevision/api";
import { Command, type Input } from "@rescuevision/ui";
import { fill, Heading, Results, useCommand } from "../common";
import type { Detail, Locale, Props } from "./manage";
import { SosWait } from "./ghosts";

const resolution = (t: Locale["t"]): Input => ({ key: "note", label: t("resolutionNote"), limit: 500,
  schema: z.union([z.literal(""), z.string().trim().min(1).max(500)]) });

function Alert({ row, locale }: { row: SosAlert; locale: Locale }) {
  const { t } = locale;
  const number = (value: number, digits: number) => value.toLocaleString(locale.locale, { maximumFractionDigits: digits });
  const time = (value: string) => new Date(value).toLocaleString(locale.locale);
  const place = fill(t("sosPlace"), { lat: number(row.location.lat, 5), lon: number(row.location.lon, 5),
    error: row.location_error_m === null ? "—" : number(row.location_error_m, 1) });
  const raised = fill(t("sosRaisedAt"), { time: time(row.triggered_at) });
  const acknowledged = row.acknowledged_at && fill(t("sosAcknowledgedAt"), { time: time(row.acknowledged_at) });
  const resolved = row.resolved_at && fill(t("sosResolvedAt"), { time: time(row.resolved_at) });
  return <>
    <p className={row.status === "TRIGGERED" ? "font-semibold text-severity-critical" : "font-semibold"}>{t(row.status)}</p>
    {row.message && <p><bdi>{row.message}</bdi></p>}
    <p className="text-sm tabular-nums">{place}</p>
    <p className="text-sm text-fg-muted tabular-nums">{raised}</p>
    {acknowledged && <p className="text-sm text-fg-muted tabular-nums">{acknowledged}</p>}
    {resolved && <p className="text-sm text-fg-muted tabular-nums">{resolved}</p>}
    {row.resolution_note && <p><bdi>{row.resolution_note}</bdi></p>}
  </>;
}

// w6: everyone in the incident reads SOS alerts; holders of sos.respond acknowledge and resolve them.
export function SosPanel(props: Props & { item: Detail }) {
  const { client, scope, user, locale, item } = props;
  const { t } = locale;
  const [api] = useState(() => sos(client, scope, item.id));
  const [changes] = useState(() => lifecycle(client, scope));
  const command = useCommand({ api: changes, locale });
  const query = api.useAlerts();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  const responder = item.participation_status === "ACTIVE" && !item.is_historical
    && item.status !== "CLOSED" && user.permissions.includes("sos.respond");
  return <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4" aria-label={t("sosAlerts")}>
    <Heading title={t("sosAlerts")} />
    <Results held={query.isSuccess && !query.isFetchedAfterMount} locale={locale} query={query} empty={rows?.length === 0} pending={<SosWait responder={responder} />}>
      {rows && rows.length > 0 && <div className="grid min-inline-0 gap-3 @3xl:grid-cols-2">{rows.map(row => <article key={row.id} data-sos={row.status} className="grid content-start gap-1.5 rounded-xl border border-border bg-field/40 p-4">
        <Alert row={row} locale={locale} />
        {responder && row.status !== "RESOLVED" && <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2 pbs-2">
          {row.status === "TRIGGERED" && <Command icon={Check} {...command} primary label={t("acknowledgeSos")} run={async () => {
            await api.acknowledge(row.id);
            return t("done");
          }} />}
          <Command icon={CircleCheck} {...command} label={t("resolveSos")} inputs={[resolution(t)]}
            run={async values => {
              await api.resolve(row.id, (values.note ?? "").trim() || null);
              return t("done");
            }} />
        </div>}
      </article>)}</div>}
    </Results>
  </section>;
}
