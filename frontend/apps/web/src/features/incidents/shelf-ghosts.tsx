import { Activity, Building2, Camera, ChartNoAxesColumn, Download, FileText, FolderOpen, Images, Layers, Layers2, Plus, Scan, ScanSearch, Waypoints } from "lucide-react";
import type { ReactNode } from "react";
import type { Profile } from "@rescuevision/api";
import { Bone, times, type BoneSize } from "@rescuevision/ui";
import { Pending, type Locale } from "../common";
import { FactsGhost, Known, Knob, Lines, SlipGhost, Tools } from "../ghosts";
import { RecordGhost } from "../record";

// Panels that open from the records shelf. Their code arrives later than the click, so what they
// look like while loading lives here, and the panels use the same parts while their data loads.

interface Props { locale: Locale; user?: Pick<Profile, "permissions"> }
const can = (user: Props["user"], permission: string) => !user || user.permissions.includes(permission);

export function ReportsWait({ locale, writer }: { locale: Locale; writer?: boolean }) {
  return <>{writer && <><p>{locale.t("reportPeriod")}</p><Known icon={Plus} label={locale.t("reportNew")} /></>}<div className="grid min-inline-0"><RecordGhost icon={FileText} count={3} meta={["lg"]} /></div></>;
}
export function ReportsGhost({ locale, user }: Props) {
  return <section className="grid min-inline-0 gap-2 wrap-anywhere">
    <Pending locale={locale}><ReportsWait locale={locale} writer={can(user, "report.generate")} /></Pending>
  </section>;
}
export function SharedReportsGhost({ locale }: Props) {
  return <section className="grid min-inline-0 gap-2 wrap-anywhere">
    <Known icon={FolderOpen} label={locale.t("reportBrowse")} primary /><Known icon={FileText} label={locale.t("reports")} />
  </section>;
}

// A number with its name, in the small tiles of the totals.
export const tile = "grid gap-1 rounded-lg border border-border bg-field/40 p-3 text-xs text-fg-muted tabular-nums";
export function TotalsWait() {
  return <ul className="grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-4">{times(4, index => <li key={index} className={tile}>
    <strong className="text-sm text-fg"><Bone size="md" /></strong><span><Bone size="lg" /></span>
  </li>)}</ul>;
}
export function BuildingsWait() { return <RecordGhost icon={Building2} count={6} meta={["md", "sm", "sm"]} />; }
export function BuildingsGhost({ locale, user }: Props) {
  const { t } = locale;
  const writer = can(user, "analysis.run");
  return <section className="grid min-inline-0 gap-3 wrap-anywhere">
    <section className="grid gap-3"><h3>{t("damageTotals")}</h3><Pending locale={locale}><TotalsWait /></Pending></section>
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      {writer && <Knob size="lg" />}<Known icon={Scan} label={t("positionArea")} />
    </div>
    <Pending locale={locale}><BuildingsWait /></Pending>
  </section>;
}

export const strip = "grid min-inline-0 gap-2 border-bs border-border py-3";
export function DetectionsWait({ tracks }: { tracks?: boolean }) {
  return times(4, index => <article key={index} className={strip}>
    <Known icon={tracks ? Waypoints : ScanSearch} name={tracks ? "xl" : "sm"} expanded={false} />
    <p className="text-sm font-medium"><Bone size="lg" /></p>
  </article>);
}
export function EvidenceGhost({ locale }: Props) {
  const { t } = locale;
  return <section className="grid min-inline-0 gap-2 wrap-anywhere">
    <Known icon={Scan} label={t("positionArea")} />
    <div data-segments="" className="flex flex-wrap gap-1"><Known icon={ScanSearch} label={t("detections")} pressed /><Known icon={Waypoints} label={t("tracks")} pressed={false} /></div>
    <Pending locale={locale}><DetectionsWait /></Pending>
  </section>;
}

export function LayersWait({ locale: { t } }: Props) {
  return <>
    <div className="grid grid-cols-2 gap-2 text-sm @2xl:grid-cols-4">{times(8, index => <p key={index} className="grid content-start gap-1 rounded-lg bg-field px-3 py-2 font-medium">
      <Bone size="md" /><span className="text-xs text-fg-muted"><Bone size="md" /></span>
    </p>)}</div>
    <div data-toolbar="" className="flex min-inline-0 flex-wrap items-center gap-2">
      <Known icon={Layers2} label={t("rasters")} expanded={false} /><p>{t("exportNotice")}</p>
      <Known icon={Scan} label={t("positionArea")} /><Known icon={Download} label={t("exportLayer")} />
    </div>
  </>;
}
export function LayersGhost({ locale }: Props) { return <Pending locale={locale}><LayersWait locale={locale} /></Pending>; }

export function BatchesHead({ locale, name, code }: Props & { name: ReactNode; code: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-2">
    <h3 className="flex items-center gap-2 text-xl font-semibold"><Layers aria-hidden className="block-5 inline-5 shrink-0 text-accent" />{locale.t("ingestBatches")}</h3>
    <p className="text-sm text-fg-muted"><bdi>{name}</bdi> · <bdi className="font-mono">{code}</bdi></p>
  </div>;
}
export function BatchesWait() {
  return <SlipGhost icon={FolderOpen}><p className="text-sm font-medium"><Bone size="md" /></p><p className="text-sm text-fg-muted"><Bone size="xl" /></p></SlipGhost>;
}
export function BatchesGhost({ locale, incident, upload }: Props & { incident: { name: string; code: string }; upload: boolean }) {
  return <section className="grid min-inline-0 gap-3 wrap-anywhere">
    <BatchesHead locale={locale} name={incident.name} code={incident.code} />
    {upload && <Known icon={Plus} primary label={locale.t("ingestNewBatch")} />}
    <Pending locale={locale}><BatchesWait /></Pending>
  </section>;
}

export function CapturesWait({ locale, uploader }: { locale: Locale; uploader?: boolean }) {
  return <>{uploader && <Known icon={Camera} label={locale.t("captureAdd")} />}<div className="grid min-inline-0 gap-3"><SlipGhost icon={Camera}>
    <p className="flex items-center gap-2 font-medium"><Images aria-hidden className="block-4 inline-4 shrink-0 text-fg-muted" /><Bone size="lg" /></p>
    <span className="text-sm text-fg-muted"><Bone size="md" /></span>
  </SlipGhost></div></>;
}
export function CapturesGhost({ locale, user }: Props) {
  const { t } = locale;
  const uploader = can(user, "imagery.upload");
  return <section className="grid min-inline-0 gap-3">
    <Known icon={Activity} label={t("analysisJobs")} expanded={false} />
    <Pending locale={locale}><CapturesWait locale={locale} uploader={uploader} /></Pending>
  </section>;
}

// A detail that opens under its row: facts, then what can be done.
export function DetailWait({ lines, tools }: { lines: BoneSize[]; tools?: BoneSize[] }) {
  return <><Lines sizes={lines} />{tools && <Tools sizes={tools} />}</>;
}

export const counts = "grid gap-x-4 gap-y-2 rounded-lg bg-field p-4 text-sm tabular-nums @sm:grid-cols-2 @2xl:grid-cols-3";
export function CaptureSummaryWait() {
  return <><div className={counts}>{times(5, index => <p key={index}><Bone size="md" /></p>)}</div><Tools sizes={["md", "lg"]} /></>;
}

export function ReportWait({ locale: { t } }: Props) {
  return <>
    <h3><Bone size="xl" /></h3><FactsGhost count={5} />
    <h4 className="border-bs border-border pbs-4"><ChartNoAxesColumn aria-hidden className="block-5 inline-5 text-fg-muted" />{t("reportFrozen")}</h4>
    <p className="text-sm"><Bone size="xl" /></p>
    <dl className="grid grid-cols-2 gap-2 text-sm @2xl:grid-cols-5">{times(5, index => <div key={index} className="grid gap-1 rounded-lg bg-field px-3 py-2">
      <dt><Bone size="sm" /></dt><dd className="text-lg font-semibold"><Bone size="xs" /></dd>
    </div>)}</dl>
    <h4 className="border-bs border-border pbs-3">{t("reportCosts")}</h4><p className="text-lg font-semibold"><Bone size="lg" /></p>
    <h4>{t("reportModels")}</h4><p className="text-sm"><Bone size="lg" /></p>
    <Tools sizes={["md", "md", "sm"]} />
  </>;
}

export function RouteWait({ locale: { t } }: Props) {
  return <><p className="text-lg font-semibold"><Bone size="lg" /></p><h5 className="mbs-2 text-sm font-medium text-fg-muted">{t("routeSegments")}</h5>
    <ol className="grid gap-1 ps-8 text-sm">{times(5, index => <li key={index} className="rounded-lg px-2 py-1 odd:bg-field"><Bone size="md" /></li>)}</ol></>;
}

// A card of one file, one step or one result of an upload batch.
export const batchCard = "grid gap-2 rounded-lg bg-surface-raised p-3 text-sm wrap-anywhere";
export function CardWait({ count = 3, lines }: { count?: number; lines: BoneSize[] }) {
  return times(count, index => <article key={index} className={batchCard}>
    <div className="flex flex-wrap items-center justify-between gap-2"><strong><Bone size={index % 2 ? "lg" : "md"} /></strong><Bone size="sm" /></div>
    <Lines sizes={lines} className="text-fg-muted" />
  </article>);
}
const stages = [["ingestFilesList", 3], ["ingestPipeline", 5]] as const;
export function BatchWait({ locale }: Props) {
  const { t } = locale;
  return <div className="grid gap-4 rounded-lg border border-border bg-field p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-base"><Bone size="lg" /></strong><span className="rounded-md bg-surface-raised px-3 py-1 text-sm"><Bone size="sm" /></span></div>
    <div className="grid gap-1 rounded-lg bg-surface-raised p-3 text-sm"><p className="font-semibold">{t("ingestSummary")}</p><Lines sizes={["xl", "lg"]} /></div>
    <Tools sizes={["md", "md"]} />
    {stages.map(([title, count]) => <section key={title} className="grid gap-3 border-bs border-border pbs-4">
      <h4 className="font-semibold">{t(title)}</h4><Pending locale={locale}><CardWait count={count} lines={["md"]} /></Pending>
    </section>)}
  </div>;
}
