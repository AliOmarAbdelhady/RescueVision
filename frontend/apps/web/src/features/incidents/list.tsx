import { Activity, ChevronRight, CircleCheck, ListFilter, MapPinned, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import type { Profile } from "@rescuevision/api";
import { Action, Bone, times } from "@rescuevision/ui";
import type { Locale } from "../common";
import { cycle, Known } from "../ghosts";
import { statuses, type Selection } from "./search";

const statusIcons = { all: ListFilter, ACTIVE: Activity, CONTAINED: ShieldCheck, CLOSED: CircleCheck };

export function ListTitle({ user, locale }: { user?: Pick<Profile, "role_code">; locale: Locale }) {
  return <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
    <MapPinned aria-hidden className="block-6 inline-6 shrink-0 text-accent" />
    {user ? locale.t(user.role_code === "PLATFORM_ADMIN" ? "incidents" : "myIncidents") : <Bone>{locale.t("myIncidents")}</Bone>}
  </h2>;
}

export function StatusTabs({ locale, status, select }: { locale: Locale; status: Selection["status"]; select: (status: Selection["status"]) => void }) {
  return <div data-segments="" className="flex flex-wrap gap-1">
    {[undefined, ...statuses].map(item => <Action icon={statusIcons[item ?? "all"]} key={item ?? "all"} label={locale.t(item ?? "all")}
      pressed={item === status} variant={item === status ? "primary" : "secondary"} onPress={() => { select(item); }} />)}
  </div>;
}

// One incident of the list. The loading list fills the same places with bones.
export function ListItem({ code, name, type, severity, state, note }: {
  code: ReactNode; name: ReactNode; type: ReactNode; severity: ReactNode; state: ReactNode; note?: ReactNode;
}) {
  return <li className="relative grid min-inline-0 items-center gap-2 py-3 @2xl:flex @2xl:gap-4">
    <bdi className="wrap-anywhere @2xl:me-3 @2xl:shrink-0 font-mono text-sm text-fg-muted">{code}</bdi>
    <div className="flex min-inline-0 items-center gap-2 @2xl:grow">
      {name}
      <ChevronRight aria-hidden className="block-4 inline-4 shrink-0 text-accent @2xl:absolute @2xl:inset-e-3 rtl:rotate-180" />
    </div>
    <div className="shrink-0 text-sm @2xl:pe-8">
      <div className="flex flex-wrap items-center gap-2 @2xl:justify-end"><span>{type}</span>{severity}
        <span className="rounded-full border border-border bg-field px-3 py-1 text-xs font-medium">{state}</span>
      </div>
      {note}
    </div>
  </li>;
}

export function ItemsGhost({ count = 2 }: { count?: number }) {
  return <ul data-register="" className="divide-y divide-border">{times(count, index => <ListItem key={index}
    code={<Bone>INC-0000-0000</Bone>} name={<Known name={index % 2 ? 6 : 5} />} type={<Bone size="sm" />}
    severity={<span><Bone size="sm" /></span>} state={<Bone size="sm" />} />)}</ul>;
}

// The people of an incident, under each other or in two columns.
export function AgencyRow({ name, state }: { name: ReactNode; state: ReactNode }) {
  return <li className="flex min-inline-0 flex-wrap justify-between gap-2 border-bs border-border py-3 text-sm">
    <bdi className="font-medium wrap-anywhere">{name}</bdi>
    <p>{state}</p>
  </li>;
}
export function AgenciesGhost() {
  return times(4, index => <AgencyRow key={index} name={<Bone size={cycle(index)} />} state={<Bone size="md" />} />);
}
