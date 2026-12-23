import { Building2, Calculator, Cpu, History, Landmark, Pencil, Phone, Plus, Search, ShieldAlert, Star, Truck, UserRound, UserRoundMinus, UserRoundPlus, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import type { Profile } from "@rescuevision/api";
import { Bone, times } from "@rescuevision/ui";
import { Heading, Pending, type Locale } from "../common";
import { cycle, Known, Lines, MapGhost, Quiet, RowGhost, Tools } from "../ghosts";
import { RecordGhost } from "../record";

interface Props { locale: Locale }

export function AuditTable({ locale: { t }, children }: Props & { children: ReactNode }) {
  return <div className="max-block-144 min-inline-0 overflow-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label={t("audit")}>
    <table className="inline-full table-fixed" aria-label={t("audit")}>
      <thead className="text-fg-muted">
        <tr><th scope="col">{t("auditAction")}</th><th scope="col">{t("auditRecord")}</th><th scope="col">{t("auditWhen")}</th></tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}
export function AuditRow({ action, table, id, when }: Record<"action" | "table" | "id" | "when", ReactNode>) {
  return <tr className="border-bs border-border hover:bg-field">
    <td><div className="flex min-inline-0 items-center gap-2 font-medium">
      <History aria-hidden className="hidden block-4 inline-4 shrink-0 text-accent @xl:block" />
      <bdi className="min-inline-0 wrap-anywhere">{action}</bdi>
    </div></td>
    <td><bdi>{table}</bdi>{id && <bdi className="block font-mono text-xs text-fg-muted">{id}</bdi>}</td>
    <td className="tabular-nums text-fg-muted">{when}</td>
  </tr>;
}
export function AuditWait({ locale }: Props) {
  return <AuditTable locale={locale}>{times(10, index => <AuditRow key={index} action={<Bone size={index % 3 ? "sm" : "md"} />}
    table={<Bone size="md" />} id={<Bone size="sm" />} when={<Bone size="md" />} />)}</AuditTable>;
}

export function AgenciesWait() { return <RecordGhost icon={Landmark} meta={[]} />; }
export function PeopleWait() { return <RecordGhost icon={UserRound} count={7} meta={["sm"]} />; }
export function InviteWait({ locale }: Props) { return <div data-tool=""><Known primary icon={UserRoundPlus} label={locale.t("invite")} /></div>; }
export function TeamsWait() { return <RecordGhost icon={UsersRound} count={2} meta={["lg"]} />; }
export function VehiclesWait() { return <RowGhost icon={Truck} count={2} name="sm" note="md" buttons={[[Pencil, ""]]} />; }

// A dashboard panel of the administrators, before its code has arrived.
export function DirectoryGhost({ name, locale, user }: Props & { name: "agencies" | "audit_log" | "users" | "teams"; user: Profile }) {
  const { t } = locale;
  const wait = (children: ReactNode) => <Pending locale={locale}>{children}</Pending>;
  switch (name) {
    case "agencies": return <>{user.permissions.includes("agency.manage") && <Known primary icon={Plus} label={t("addAgency")} />}{wait(<AgenciesWait />)}</>;
    case "audit_log": return wait(<AuditWait locale={locale} />);
    case "users": return <><InviteFrame locale={locale} />{wait(<PeopleWait />)}</>;
    case "teams": return <>
      <Heading title={t("teams")}><Known primary icon={Plus} label={t("addTeam")} /></Heading>{wait(<TeamsWait />)}
      <Heading title={t("vehicles")}><Known icon={Plus} label={t("addVehicle")} /></Heading>{wait(<VehiclesWait />)}
    </>;
  }
}
function InviteFrame({ locale }: Props) { return <Pending locale={locale}><InviteWait locale={locale} /></Pending>; }

// A list with its "create" button above it. The button waits for the list, so it is part of the placeholder.
function Creates({ label, children }: { label: string; children: ReactNode }) {
  return <><div data-tool=""><Known icon={Plus} label={label} /></div><div className="grid min-inline-0">{children}</div></>;
}
export function FacilitiesWait({ locale }: Props) { return <Creates label={locale.t("addFacility")}><RecordGhost icon={Building2} count={6} meta={["md"]} /></Creates>; }
export function FacilitiesGhost({ locale }: Props) {
  return <><p className="text-sm text-fg-muted">{locale.t("capacityHint")}</p><Pending locale={locale}><FacilitiesWait locale={locale} /></Pending></>;
}
export function RulesWait({ locale }: Props) { return <Creates label={locale.t("ruleAdd")}><RecordGhost icon={ShieldAlert} count={5} meta={["sm", "sm"]} /></Creates>; }
export function RulesGhost({ locale }: Props) { return <Pending locale={locale}><RulesWait locale={locale} /></Pending>; }
export function ModelsWait({ locale }: Props) { return <Creates label={locale.t("modelRegister")}><RecordGhost icon={Cpu} count={6} meta={["sm"]} /></Creates>; }
export function ModelsGhost({ locale }: Props) { return <Pending locale={locale}><ModelsWait locale={locale} /></Pending>; }
export function PricesWait({ locale }: Props) { return <Creates label={locale.t("profileCreate")}><RecordGhost icon={Calculator} count={1} meta={[]} /></Creates>; }
export function PricesGhost({ locale }: Props) { return <Pending locale={locale}><PricesWait locale={locale} /></Pending>; }

// While a list refreshes, its "create" button keeps its place and waits.
export function Resting({ label }: { label: string }) {
  return <div aria-hidden inert data-tool=""><Known icon={Plus} label={label} /></div>;
}

export function PersonWait() {
  return <><div className="grid gap-0.5 text-sm"><Lines sizes={["lg", "md"]} /></div><Tools sizes={["sm", "md"]} /></>;
}
export function AgencyWait({ locale: { t } }: Props) {
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2"><strong><Bone size="sm" /></strong><span className="rounded-md bg-field px-3 py-1 text-sm"><Bone size="sm" /></span></div>
    <span className="flex items-center gap-2 text-sm"><Phone aria-hidden className="block-4 inline-4 text-accent" /><Bone size="md" /></span>
    <Tools sizes={["md", "md"]} />
    <section className="grid min-inline-0 gap-3 border-bs border-border pbs-4"><h3>{t("jurisdiction")}</h3><MapGhost /></section>
  </>;
}
export function MembersWait({ locale: { t }, writer }: Props & { writer: boolean }) {
  return times(3, index => <div key={index} data-toolbar="" data-row="" className="flex min-inline-0 flex-wrap items-center gap-x-2 gap-y-1">
    <span className="me-auto grid min-inline-0"><span className="text-sm font-semibold"><Bone size="md" /></span><span className="text-xs"><Bone size="md" /></span></span>
    {writer && <><Quiet icon={Star} label={t("makeLeader")} /><Quiet icon={UserRoundMinus} label={t("removeMember")} /></>}
  </div>);
}

// The two tables of a price profile. Which grades and materials it holds is part of the answer.
export function PriceGhost({ locale: { t } }: Props) {
  return <div className="@container grid min-inline-0 gap-5">
    <div className="flex flex-wrap items-baseline gap-2 text-sm"><Bone size="md" /><Bone size="xs" /><Bone size="sm" /><Bone size="lg" /></div>
    <div className="grid min-inline-0 gap-2">
      <h4>{t("damageGrade")}</h4><p className="text-sm text-fg-muted">{t("ratioShare")}</p>
      <dl className="grid grid-cols-2 gap-2 text-sm @2xl:grid-cols-4">{times(4, index => <div key={index} className="grid gap-1 rounded-lg bg-field px-3 py-2">
        <dt><Bone size="sm" /></dt><dd className="font-semibold"><Bone size="sm" /></dd>
      </div>)}</dl>
    </div>
    <div className="grid min-inline-0 gap-2">
      <h4>{t("ratePerMetre")}</h4>
      <div className="overflow-hidden rounded-lg border border-border"><table className="inline-full">
        <thead><tr><th scope="col">{t("buildingUse")}</th>{times(5, index => <th key={index} scope="col"><Bone size="sm" /></th>)}</tr></thead>
        <tbody>{times(6, row => <tr key={row} className="border-bs border-border"><th scope="row"><Bone size="sm" /></th>
          {times(5, index => <td key={index}><Bone size="sm" /></td>)}</tr>)}</tbody>
      </table></div>
    </div>
    <Tools sizes={["md", "md", "md"]} />
  </div>;
}

const card = "grid gap-2 rounded-lg bg-surface-raised p-3 wrap-anywhere";
export function ReportCards({ detailed }: { detailed?: boolean }) {
  return times(3, index => <article key={index} className={card}>
    <strong><Bone size={cycle(index)} /></strong>
    <Lines sizes={detailed ? ["md", "xl", "lg"] : ["md"]} className="text-sm text-fg-muted" />
    {detailed && <Tools sizes={["md", "md", "md"]} />}
  </article>);
}
export function CitizensGhost({ locale }: Props) {
  const { t } = locale;
  return <div className="grid gap-5">
    <section className="grid gap-3"><h3 className="text-lg font-semibold">{t("unmatchedQueue")}</h3><Pending locale={locale}><ReportCards detailed /></Pending></section>
    <section className="grid gap-3 border-bs border-border pbs-4"><Known icon={Search} label={t("citizenLookup")} /></section>
  </div>;
}
