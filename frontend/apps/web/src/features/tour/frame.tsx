import type { ReactNode } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Download, Maximize, Smartphone, UsersRound, type LucideIcon } from "lucide-react";
import type { language } from "@rescuevision/i18n";
import { Bone, Scene } from "@rescuevision/ui";
import { Control } from "./control";
import { canFill } from "./screen";

type Locale = ReturnType<typeof language>;
const nothing = () => undefined;
export const strong = "flex min-block-12 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-base font-semibold text-surface";
export const save = "flex min-block-11 items-center gap-2 rounded-lg border border-border bg-field/55 px-3 text-sm font-medium hover:border-accent";
export const player = "group/film relative isolate aspect-video inline-full overflow-hidden rounded-xl bg-brand-night text-white shadow-panel select-none data-quiet:cursor-none";
export const slide = "@container relative aspect-video inline-full touch-pan-y touch-pinch-zoom overflow-hidden rounded-xl bg-brand-night shadow-panel select-none";
const parts = [["people", "demoPeople", UsersRound], ["app", "appTitle", Smartphone], ["files", "filesTitle", BookOpen]] as const;

export function Block({ id, icon: Icon, title, children, lead }: { id: string; icon: LucideIcon; title: string; lead?: string; children: ReactNode }) {
  return <section id={id} aria-labelledby={id + "-title"} data-block="" tabIndex={-1} className="grid min-inline-0 content-start gap-4 scroll-m-4 rounded-xl border border-border bg-surface-raised/90 p-4 shadow-rim outline-none sm:p-6">
    <h2 id={id + "-title"} className="flex items-center gap-3 text-xl font-semibold tracking-tight sm:text-2xl">
      <Icon aria-hidden className="block-6 inline-6 shrink-0 text-gold" />{title}
    </h2>
    {lead && <p className="text-fg-muted">{lead}</p>}
    {children}
  </section>;
}

export function Keep({ title, first, children }: { title: string; first?: boolean; children: ReactNode }) {
  return <div className={"grid gap-3" + (first ? "" : " border-bs border-border pbs-4")}>
    <h3 className="font-semibold">{title}</h3>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>;
}

// A download whose name is known and whose address is not yet.
function File({ name }: { name: string }) {
  return <span data-save="" className={save}><Download aria-hidden className="block-4.5 inline-4.5 shrink-0 text-accent" />{name}</span>;
}
export function FilmGhost() {
  return <div className="grid gap-3"><div data-film="" className={player}><Scene kind="film" /></div></div>;
}
export function SlidesGhost({ locale: { t } }: { locale: Locale }) {
  return <div data-slides="" className="grid content-center gap-3">
    <div role="group" className={slide}><Scene kind="picture" /></div>
    <div dir="ltr" data-bar="" className="flex items-center justify-between gap-2">
      <Control icon={ChevronLeft} label={t("slidePrevious")} onPress={nothing} />
      <p className="grow text-center text-sm font-medium text-fg-muted"><Bone size="sm" /></p>
      {canFill() && <Control icon={Maximize} label={t("slideFull")} onPress={nothing} />}
      <Control icon={ChevronRight} label={t("slideNext")} onPress={nothing} />
    </div>
  </div>;
}
export function FilmFilesGhost({ locale: { t }, watch }: { locale: Locale; watch?: boolean }) {
  const files = <><File name={t("saveFilmBest")} /><File name={t("saveFilm")} /></>;
  return watch ? <div className="grid gap-3"><h3 className="font-semibold">{t("filmTitle")}</h3><FilmGhost /><div className="flex flex-wrap gap-2">{files}</div></div> :
    <Keep first title={t("filmTitle")}>{files}</Keep>;
}
export function SlideFilesGhost({ locale, watch }: { locale: Locale; watch?: boolean }) {
  const { t } = locale;
  const files = <><File name={t("savePptx")} /><File name={t("savePdf")} /></>;
  return watch ? <div className="grid gap-3 border-bs border-border pbs-4"><h3 className="font-semibold">{t("slidesTitle")}</h3><SlidesGhost locale={locale} /><div className="flex flex-wrap gap-2">{files}</div></div> :
    <Keep title={t("slidesTitle")}>{files}</Keep>;
}
export function BookGhost({ locale: { t } }: { locale: Locale }) {
  return <div className="grid gap-3 border-bs border-border pbs-4">
    <h3 className="font-semibold">{t("bookTitle")}</h3>
    <p className="text-sm text-fg-muted"><Bone size="lg" /></p>
    <span className={strong}><BookOpen aria-hidden className="block-5 inline-5 shrink-0" />{t("bookRead")}</span>
    <div className="flex flex-wrap gap-2"><File name={t("saveDocx")} /><File name={t("savePdf")} /></div>
  </div>;
}
export function AppGhost({ locale: { t } }: { locale: Locale }) {
  return <div className="grid gap-4">
    <span className={strong}><Smartphone aria-hidden className="block-5 inline-5 shrink-0" />{t("appAndroid")}</span>
    <p className="text-sm text-fg-muted">{t("appAndroidHint")}</p>
    <p className="text-sm text-fg-muted"><Bone size="lg" /></p>
  </div>;
}

export function AboutLead({ locale: { t } }: { locale: Locale }) {
  return <div data-lead="" className="grid gap-2">
    <p className="font-display text-3xl font-bold tracking-tight text-balance sm:text-5xl">{t("aboutLink")}</p>
    <p className="text-lg text-fg-muted">{t("aboutLead")}</p>
    <p className="text-sm text-fg-muted pointer-coarse:hidden">{t("showKeys")}</p>
  </div>;
}
export function StartLead({ locale: { t } }: { locale: Locale }) {
  return <>
    <div data-lead="" className="grid gap-2">
      <p className="font-display text-3xl font-bold tracking-tight text-balance sm:text-5xl">{t("demoTitle")}</p>
      <p className="text-lg text-fg-muted">{t("startLead")}</p>
    </div>
    <nav aria-label={t("aboutSections")} className="flex flex-wrap gap-2">
      {parts.map(([id, label, Icon]) =>
        <a key={id} href={"#" + id} className="flex min-block-11 items-center gap-2 rounded-full border border-border bg-surface-raised/90 px-4 text-sm font-semibold">
          <Icon aria-hidden className="block-4.5 inline-4.5" />{t(label)}
        </a>)}
    </nav>
  </>;
}
export const aboutPage = "mx-auto grid inline-full max-inline-6xl gap-6 px-3 py-4 sm:px-5 lg:py-8";
export const startPage = "mx-auto grid inline-full max-inline-3xl gap-5 px-3 py-4 sm:px-5 lg:py-8";
