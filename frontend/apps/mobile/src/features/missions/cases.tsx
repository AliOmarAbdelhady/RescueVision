import { ChevronDown, ChevronUp, ClipboardPlus, FilePenLine, History, Users } from "lucide-react-native";
import type { CasePhoto } from "../sos/photo";
import { Changes } from "./changes";
import { Timeline } from "./timeline";
import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useLiveIncident, assignedCases, cases, type AssistanceCase, type Gateway, type Profile, type Scope } from "@rescuevision/api";
import { coordinates, localizedNumber, type language } from "@rescuevision/i18n";
import { Bone, FieldPanel, SectionHeading, Action, Skeleton } from "@rescuevision/ui/native";
import { Known } from "../ghosts";
import { report, Status, StatusGhost } from "../status";

interface Props { saving?: (active: boolean) => void; client: Gateway; locale: ReturnType<typeof language>; user: Profile }

function CaseWait({ user, locale: { t } }: Pick<Props, "user" | "locale">) {
  return <>
    <Bone size="xl" />
    <View className="gap-1 rounded-xl bg-field p-3">
      <Bone size="md" type="font-sans text-lg" /><Bone size="full" type="font-mono text-sm" /><Bone size="sm" type="font-mono text-sm" /><Bone size="lg" type="font-sans text-sm" />
    </View>
    {(user.permissions.includes("case.update") || user.permissions.includes("case.verify")) && <Known icon={FilePenLine} closed label={t("fieldChanges")} />}
    <Known icon={History} closed label={t("caseTimeline")} />
  </>;
}

function Inspect({ client, scope, row, locale, user, saving, photo }: Props & { photo: CasePhoto; scope: Scope; row: AssistanceCase }) {
  const { t } = locale;
  const [api] = useState(() => cases(client, scope, row.incident_id));
  const query = api.useCase(row.id);
  const current = query.isSuccess && query.isFetchedAfterMount && !query.isFetching ? query.data : undefined;
  const count = current && t("caseCount").replace("{count}", current.people_count.toLocaleString(locale.locale));
  const location = current && coordinates(locale, current.location);
  const accuracy = current && current.location_error_m !== null
    ? t("caseAccuracy").replace("{distance}", localizedNumber(locale, current.location_error_m)) : undefined;
  const seen = current?.last_seen_at && t("caseSeen").replace("{time}", new Date(current.last_seen_at).toLocaleString(locale.locale));
  return <View className="gap-3">
    <Status query={query} locale={locale} pending={<CaseWait user={user} locale={locale} />} />
    {current && (current.assigned_mission_id === row.assigned_mission_id ? <>
      <Text className="font-sans text-base font-semibold text-accent">{t(current.status)} · {t(current.triage)} · {t(current.source)}</Text>
      {current.inside_danger_zone && <Text accessibilityRole="alert" className="rounded-md bg-severity-critical/10 p-3 font-sans text-base font-semibold text-severity-critical">{t("caseDanger")}</Text>}
      {current.is_outdated && <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("caseOld")}</Text>}
      <View className="gap-1 rounded-xl bg-field p-3">
        <Text className="font-sans text-lg font-semibold text-fg">{count}</Text>
        <Text className="font-mono text-sm text-fg">{location}</Text>
        {accuracy && <Text className="font-sans text-sm text-fg-muted">{accuracy}</Text>}
        {seen && <Text className="font-sans text-sm text-fg-muted">{seen}</Text>}
      </View>
      {(user.permissions.includes("case.update") || user.permissions.includes("case.verify")) &&
        <Changes photo={photo} row={current} locale={locale} scope={scope} client={client} user={user} saving={saving} />}
      <Timeline api={api} id={current.id} locale={locale} />
    </> : <Text accessibilityRole="alert" className="font-sans text-base font-medium text-severity-high">{t("caseMoved")}</Text>)}
  </View>;
}

export function useCaseRows(props: Props) {
  const { user, client, locale } = props;
  const { t } = locale;
  const [scope] = useState<Scope>(() => ({ channel: "mobile", actor: user.id, agency: user.agency?.id }));
  const [api] = useState(() => assignedCases(client, scope));
  const [open, toggle] = useState(false);
  const [selected, select] = useState<string>();
  const [checked, check] = useState<string>();
  const [staged, stage] = useState<{ id: string; incident: string; draft: CasePhoto["draft"] }>();
  const allowed = user.permissions.includes("incident.view");
  const query = api.useAssigned(allowed && open);
  const current = allowed && open && query.isSuccess ? query.data.pages.flatMap(page => page.items) : undefined;
  const target = current?.find(item => item.id === selected);
  const live = useLiveIncident(client, scope, target?.incident_id ?? "", Boolean(target));
  if (selected && (!allowed || (!target && !query.isFetching))) select(undefined);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") { toggle(false); select(undefined); }
    });
    return () => { subscription.remove(); };
  }, []);
  if (!allowed) return [];
  const rows = live !== "denied" ? current : undefined;
  return [<FieldPanel motif="signals" key="case-header">
    {open && <SectionHeading icon={Users} label={t("myCases")} />}
    <Action icon={Users} expanded={open} variant="secondary" label={t(open ? "caseHide" : "myCases")} onPress={() => { select(undefined); toggle(!open); }} />
    {target && <Text className="font-sans text-base text-fg">{t(live)}</Text>}
    {open && <Status locale={locale} query={query} />}
    {rows && !rows.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
    {open && query.shifted && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={query.isFetching}
      onPress={() => { select(undefined); query.restart().catch(report); }} />}
  </FieldPanel>, ...(open && query.isLoading ? [<FieldPanel motif="signals" key="case-pending">
    <Skeleton silent label={t("loading")}><View className="gap-3"><Known icon={ClipboardPlus} closed bone="lg" /><Bone size="lg" /></View></Skeleton>
  </FieldPanel>] : []), ...(rows ?? []).map(row => <FieldPanel motif="signals" key={"case-" + row.id}>
    <Action icon={ClipboardPlus} expanded={selected === row.id} variant={selected === row.id ? "primary" : "secondary"} label={row.code} onPress={() => {
      if (selected === row.id) select(undefined);
      else { check(undefined); select(row.id); query.refetch().then(() => { check(row.id); }).catch(report); }
    }} />
    {selected === row.id && checked !== row.id ? <Skeleton label={t("loading")}><View className="gap-3"><StatusGhost locale={locale} /><CaseWait user={user} locale={locale} /></View></Skeleton> :
    selected === row.id ? <Inspect {...props} scope={scope} row={row} photo={{
      draft: staged?.id === row.id && staged.incident === row.incident_id ? staged.draft : undefined,
      stage: draft => { stage(draft ? { id: row.id, incident: row.incident_id, draft } : undefined); },
    }} /> :
      <Text className="font-sans text-base font-semibold text-accent">{t(row.status)} · {t(row.triage)}</Text>}
  </FieldPanel>), ...(open && query.hasNextPage && !query.error ? [<View key="case-footer">
    <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />
  </View>] : [])];
}
