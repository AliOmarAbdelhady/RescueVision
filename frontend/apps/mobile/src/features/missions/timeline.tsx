import { ChevronDown, ChevronUp, History } from "lucide-react-native";
import { useState } from "react";
import { Text, View } from "react-native";
import type { Cases } from "@rescuevision/api";
import { coordinates, type language } from "@rescuevision/i18n";
import { Action, Bone, times } from "@rescuevision/ui/native";
import { report, Status } from "../status";

interface Props { api: Cases; id: string; locale: ReturnType<typeof language> }

function Events({ api, id, locale }: Props) {
  const { t } = locale;
  const query = api.useTimeline(id);
  const page = query.isSuccess && query.isFetchedAfterMount && !query.isFetching ? query.data.pages.at(-1) : undefined;
  return <View className="gap-3">
    <Status locale={locale} query={query} pending={times(2, index => <View key={index} className="gap-1 border-s-2 border-gold/50 ps-3 py-2">
      <Bone size="md" type="font-sans text-sm" /><Bone size="lg" type="font-sans text-lg" /><Bone size="sm" />
    </View>)} />
    {page && !page.items.length && <Text className="py-4 text-center font-sans text-base text-fg-muted">{t("noRecords")}</Text>}
    {page?.items.map(event => {
      const location = event.location && coordinates(locale, event.location);
      return <View key={event.id} className="gap-1 border-s-2 border-gold/50 ps-3 py-2">
        <Text className="font-sans text-sm text-fg-muted">{new Date(event.created_at).toLocaleString(locale.locale)}</Text>
        <Text className="font-sans text-lg font-semibold text-fg">{t(event.event_type)}</Text>
        {event.from_status && <Text className="font-sans text-sm text-fg-muted">{t(event.from_status)}</Text>}
        {event.to_status && <Text className="font-sans text-base font-semibold text-fg">{t(event.to_status)}</Text>}
        {event.triage && <Text className="font-sans text-base text-fg">{t(event.triage)}</Text>}
        {event.note && <Text className="font-sans text-base text-fg">{event.note}</Text>}
        {location && <Text className="font-mono text-sm text-fg">{location}</Text>}
        {event.media_id && <Text className="font-mono text-sm text-fg">{event.media_id}</Text>}
      </View>;
    })}
    {query.hasNextPage && !query.error && <Action icon={ChevronDown} variant="quiet" label={t("more")} disabled={query.isFetching}
      onPress={() => { query.fetchNextPage().catch(report); }} />}
    {(query.shifted || (query.data?.pages.length ?? 0) > 1) && <Action icon={ChevronUp} variant="quiet" label={t("firstPage")} disabled={query.isFetching}
      onPress={() => { query.restart().catch(report); }} />}
  </View>;
}

export function Timeline(props: Props) {
  const [open, toggle] = useState(false);
  return <>
    <Action icon={History} expanded={open} variant="secondary" label={props.locale.t(open ? "caseTimelineHide" : "caseTimeline")}
      onPress={() => { toggle(!open); }} />
    {open && <Events {...props} />}
  </>;
}
