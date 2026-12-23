import { Ban, CircleX, Search, ShieldCheck, UserRoundCheck } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { citizenAdmin, type CitizenAdmin, type Gateway, type Profile } from "@rescuevision/api";
import { coordinates, requestStates } from "@rescuevision/i18n";
import { Action, Command } from "@rescuevision/ui";
import { Results, useCommand, value, type AdminProps } from "../common";
import { ReportCards } from "./ghosts";

interface Panel { api: CitizenAdmin; locale: AdminProps["locale"] }

const optionalReason = z.union([z.literal(""), z.string().trim().min(3).max(500)]);

function CitizenHistory({ api, locale, citizenId }: Panel & { citizenId: string }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const query = api.useCitizenRequests(citizenId);
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section className="grid gap-3 rounded-lg border border-border bg-field p-4" aria-label={t("citizenHistory")}>
    <h3 className="text-lg font-semibold">{t("citizenHistory")}</h3>
    <p className="text-sm text-fg-muted">{t("citizenId")} · <bdi className="font-mono">{citizenId}</bdi></p>
    <div className="flex flex-wrap gap-2">
      <Command icon={Ban} destructive {...command} label={t("citizenBlock")} inputs={[
        { key: "reason", label: t("citizenBlockReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
      ]} run={async values => {
        await api.block(citizenId, value(values, "reason"));
        return t("citizenBlockedStatus");
      }} />
      <Command icon={ShieldCheck} {...command} label={t("citizenUnblock")} inputs={[
        { key: "reason", label: t("citizenUnblockReason"), limit: 500, schema: optionalReason },
      ]} run={async values => {
        const reason = optionalReason.parse(values.reason ?? "");
        await api.unblock(citizenId, reason || null);
        return t("citizenUnblockedStatus");
      }} />
    </div>
    <Results query={query} locale={locale} empty={!rows?.length} pending={<ReportCards />}>
      {rows?.map(row => <article key={row.id} className="grid gap-1 rounded-lg bg-surface-raised p-3 wrap-anywhere">
        <strong>{t(row.request_type)} · {t(requestStates[row.status])}</strong>
        <time className="text-sm text-fg-muted tabular-nums" dateTime={row.created_at}>
          {new Date(row.created_at).toLocaleString(locale.locale)}
        </time>
        {row.rejection_reason && <bdi>{row.rejection_reason}</bdi>}
      </article>)}
    </Results>
  </section>;
}

function UnmatchedQueue({ api, locale, inspect }: Panel & { inspect: (citizenId: string) => void }) {
  const { t } = locale;
  const command = useCommand({ api, locale });
  const query = api.useUnmatched();
  const rows = query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  return <section className="grid gap-3" aria-label={t("unmatchedQueue")}>
    <h3 className="text-lg font-semibold">{t("unmatchedQueue")}</h3>
    <Results query={query} locale={locale} empty={!rows?.length} pending={<ReportCards detailed />}>
      {rows?.map(row => <article key={row.id} className="grid gap-2 rounded-lg bg-surface-raised p-3 wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{t(row.request_type)} · {t(requestStates[row.status])}</strong>
          <time className="text-sm text-fg-muted tabular-nums" dateTime={row.created_at}>
            {new Date(row.created_at).toLocaleString(locale.locale)}
          </time>
        </div>
        {row.description && <bdi>{row.description}</bdi>}
        <p>{coordinates(locale, row.location)}</p>
        <p className="text-sm text-fg-muted">{t("citizenId")} · <bdi className="font-mono">{row.citizen_id}</bdi></p>
        <div className="flex flex-wrap gap-2">
          <Action icon={Search} variant="secondary" label={t("citizenLookup")} onPress={() => { inspect(row.citizen_id); }} />
          <Command icon={UserRoundCheck} {...command} label={t("unmatchedAssign")} inputs={[
            { key: "incident_id", label: t("reportIncident"), limit: 36, schema: z.uuid() },
          ]} run={async values => {
            await api.triage(row.id, { action: "ASSIGN_INCIDENT", incident_id: z.uuid().parse(values.incident_id) });
            return t("done");
          }} />
          <Command icon={CircleX} destructive {...command} label={t("unmatchedReject")} inputs={[
            { key: "reason", label: t("intakeReason"), limit: 500, schema: z.string().trim().min(3).max(500) },
          ]} run={async values => {
            await api.triage(row.id, { action: "REJECT", reason: value(values, "reason") });
            return t("done");
          }} />
        </div>
      </article>)}
    </Results>
  </section>;
}

export default function CitizensPanel({ client, user, locale }: { client: Gateway; user: Profile; locale: AdminProps["locale"] }) {
  const { t } = locale;
  const [api] = useState(() => citizenAdmin(client, user));
  const [citizenId, setCitizenId] = useState<string>();
  const command = useCommand({ api, locale });
  if (user.role_code !== "PLATFORM_ADMIN" || !user.permissions.includes("citizen.block")) return null;
  return <div className="grid gap-5">
    <UnmatchedQueue api={api} locale={locale} inspect={setCitizenId} />
    <section className="grid gap-3 border-bs border-border pbs-4" aria-label={t("citizenModeration")}>
      <Command icon={Search} {...command} label={t("citizenLookup")} inputs={[
        { key: "citizen_id", label: t("citizenId"), limit: 36, schema: z.uuid(), initial: citizenId ?? "" },
      ]} run={values => {
        setCitizenId(z.uuid().parse(values.citizen_id));
        return Promise.resolve(t("done"));
      }} />
      {citizenId && <CitizenHistory key={citizenId} api={api} locale={locale} citizenId={citizenId} />}
    </section>
  </div>;
}
