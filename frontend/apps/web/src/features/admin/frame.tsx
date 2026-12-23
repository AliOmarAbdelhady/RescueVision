import { Calculator, Cpu, History, Hospital, Landmark, ShieldAlert, ShieldCheck, SlidersHorizontal, Truck, Users, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import type { Profile } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import type { Locale } from "../common";

const icons = { costProfiles: Calculator, aiModels: Cpu, hazardRules: ShieldAlert, citizenModeration: ShieldCheck, facilities: Hospital,
  agencies: Landmark, users: Users, audit: History, teams: UsersRound, vehicles: Truck };
export type Panel = keyof typeof icons;
const extra: readonly Panel[] = ["costProfiles", "facilities", "hazardRules", "aiModels", "citizenModeration"];

// What this person may open (W12). The server still decides every call.
export function panelsOf(user: Profile, supplemental: boolean): Panel[] {
  const can = (permission: string) => user.permissions.includes(permission);
  const root = user.role_code === "PLATFORM_ADMIN";
  const permitted: Panel[] = [
    ...(can("cost.edit_profile") ? ["costProfiles"] as const : []), ...(root && can("model.manage") ? ["aiModels"] as const : []),
    ...(root && can("rule.manage") ? ["hazardRules"] as const : []), ...(root && can("citizen.block") ? ["citizenModeration"] as const : []),
    ...(can("user.manage") ? ["agencies", "users"] as const : []), ...(can("agency.manage") ? ["audit"] as const : []),
    ...(can("team.manage") ? ["teams", "vehicles", "facilities"] as const : []),
  ];
  return supplemental ? permitted.filter(name => extra.includes(name)) : permitted;
}

// The title and the tabs are known before the code of any panel, so they never wait.
export function AdminFrame({ locale, panels, panel, select, children }: {
  locale: Locale; panels: readonly Panel[]; panel?: Panel; select: (panel: Panel) => void; children?: ReactNode;
}) {
  const { t } = locale;
  return <section id="administration" tabIndex={-1} data-panel="" className="grid min-inline-0 gap-4 border-bs border-border pbs-6" aria-label={t("administration")}>
    <h2 className="flex items-center gap-3 text-2xl font-semibold tracking-tight"><SlidersHorizontal aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t("administration")}</h2>
    <div data-segments="" className="flex flex-wrap gap-1">
      {panels.map(name => <Action icon={icons[name]} key={name} pressed={panel === name} variant={panel === name ? "primary" : "secondary"} label={t(name)}
        onPress={() => { select(name); }} />)}
    </div>
    {children}
  </section>;
}
