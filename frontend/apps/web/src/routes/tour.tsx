import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { BookOpen, CirclePlay, Presentation, Smartphone, UsersRound, type LucideIcon } from "lucide-react";
import type { PublicFiles } from "@rescuevision/api";
import { fill, type language } from "@rescuevision/i18n";
import { RecoveryBoundary } from "@rescuevision/ui";
import { day, FilmFiles, megabytes, ReportFiles, SlideFiles } from "../features/tour/downloads";
import { useFiles } from "../features/tour/files";
import { Film } from "../features/tour/film";
import { People } from "../features/tour/people";
import { Slides } from "../features/tour/slides";
import { Masthead, useLanguage } from "./masthead";
import "./appearance.css";
import "./actions.css";
import "./surfaces.css";
import "./tour.css";

type Locale = ReturnType<typeof language>;
const START = "https://rescuevision.app/start";
const typed = START.replace("https://", "");
const parts = [["people", "demoPeople", UsersRound], ["app", "appTitle", Smartphone], ["files", "filesTitle", BookOpen]] as const;
const strong = "flex min-block-12 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-base font-semibold text-surface";

function Block({ id, icon: Icon, title, children, lead }: { id: string; icon: LucideIcon; title: string; lead?: string; children: ReactNode }) {
  return <section id={id} aria-labelledby={id + "-title"} data-block="" className="grid min-inline-0 content-start gap-4 rounded-xl border border-border bg-surface-raised/90 p-4 shadow-rim sm:p-6">
    <h2 id={id + "-title"} className="flex items-center gap-3 text-xl font-semibold tracking-tight sm:text-2xl">
      <Icon aria-hidden className="block-6 inline-6 shrink-0 text-gold" />{title}
    </h2>
    {lead && <p className="text-fg-muted">{lead}</p>}
    {children}
  </section>;
}

function Part<T>({ value, pending, locale, children }: { value: T | undefined; pending: boolean; locale: Locale; children: (value: T) => ReactNode }) {
  if (value !== undefined) return children(value);
  return pending ? <p data-loading="" role="status">{locale.t("loading")}</p> : <p role="status">{locale.t("filesMissing")}</p>;
}

function AppDownload({ android, locale }: { android: NonNullable<PublicFiles["android"]>; locale: Locale }) {
  const { t } = locale;
  return <>
    <a href={android.url} download className={strong}><Smartphone aria-hidden className="block-5 inline-5 shrink-0" />{t("appAndroid")}</a>
    <p className="text-sm text-fg-muted">{t("appAndroidHint")}</p>
    <p className="text-sm text-fg-muted">{fill(t("fileFacts"), { version: android.version, size: megabytes(locale, android.bytes), date: day(locale, android.updated) })}</p>
  </>;
}

// For the hall: the film, then the slides, then the code people scan.
function About({ locale }: { locale: Locale }) {
  const { t } = locale;
  const files = useFiles();
  const part = { pending: files.isPending, locale };
  return <div className="mx-auto grid inline-full max-inline-5xl gap-6 px-3 py-4 sm:px-5 lg:py-8">
    <div className="grid gap-2">
      <p className="font-display text-3xl font-bold tracking-tight text-balance sm:text-5xl">{t("aboutLink")}</p>
      <p className="text-lg text-fg-muted">{t("aboutLead")}</p>
    </div>
    <Block id="film" icon={CirclePlay} title={t("filmTitle")}>
      <Part {...part} value={files.data?.film}>{film => <Film film={film} locale={locale} />}</Part>
    </Block>
    <Block id="slides" icon={Presentation} title={t("slidesTitle")}>
      <Part {...part} value={files.data?.slides}>{slides => <Slides slides={slides} locale={locale} />}</Part>
    </Block>
    <Block id="scan" icon={Smartphone} title={t("scanTitle")}>
      <div className="grid items-center gap-6 md:grid-cols-2">
        <img src="/start-qr.svg" alt={fill(t("scanCode"), { address: START })} className="mx-auto aspect-square inline-full max-inline-sm rounded-xl bg-white p-3" />
        <div className="grid justify-items-start gap-4">
          <p className="text-lg">{t("scanLead")}</p>
          <bdi dir="ltr" className="font-mono text-lg font-medium text-accent">{typed}</bdi>
          <a href="/start" className={strong}>{t("scanOpen")}</a>
        </div>
      </div>
    </Block>
  </div>;
}

// Where the code leads. Made for a phone held in one hand.
function Start({ locale }: { locale: Locale }) {
  const { t } = locale;
  const files = useFiles();
  const part = { pending: files.isPending, locale };
  const { film, slides, report, android } = files.data ?? {};
  return <div className="mx-auto grid inline-full max-inline-3xl gap-5 px-3 py-4 sm:px-5 lg:py-8">
    <div className="grid gap-2">
      <p className="font-display text-3xl font-bold tracking-tight text-balance sm:text-5xl">{t("demoTitle")}</p>
      <p className="text-lg text-fg-muted">{t("startLead")}</p>
    </div>
    <nav aria-label={t("aboutSections")} className="flex flex-wrap gap-2">
      {parts.map(([id, label, Icon]) =>
        <a key={id} href={"#" + id} className="flex min-block-11 items-center gap-2 rounded-full border border-border bg-surface-raised/90 px-4 text-sm font-semibold">
          <Icon aria-hidden className="block-4.5 inline-4.5" />{t(label)}
        </a>)}
    </nav>
    <Block id="people" icon={UsersRound} title={t("demoPeople")} lead={t("demoPeopleHint")}><People locale={locale} /></Block>
    <Block id="app" icon={Smartphone} title={t("appTitle")}>
      <Part {...part} value={android}>{app => <AppDownload android={app} locale={locale} />}</Part>
      <p className="border-bs border-border pbs-4 text-sm text-fg-muted">{t("appIos")}</p>
    </Block>
    <Block id="files" icon={BookOpen} title={t("filesTitle")}>
      <Part {...part} value={film}>{item => <div className="grid gap-3">
        <h3 className="font-semibold">{t("filmTitle")}</h3><Film film={item} locale={locale} />
        <div className="flex flex-wrap gap-2"><FilmFiles film={item} locale={locale} /></div>
      </div>}</Part>
      <Part {...part} value={slides}>{item => <div className="grid gap-3 border-bs border-border pbs-4">
        <h3 className="font-semibold">{t("slidesTitle")}</h3><Slides slides={item} locale={locale} />
        <div className="flex flex-wrap gap-2"><SlideFiles slides={item} locale={locale} /></div>
      </div>}</Part>
      <Part {...part} value={report}>{item => <div className="grid gap-3 border-bs border-border pbs-4">
        <h3 className="font-semibold">{t("bookTitle")}</h3>
        <p className="text-sm text-fg-muted">{fill(t("filesUpdated"), { date: day(locale, item.updated) })}</p>
        <a href={item.pdf} target="_blank" rel="noreferrer" className={strong}><BookOpen aria-hidden className="block-5 inline-5 shrink-0" />{t("bookRead")}</a>
        <div className="flex flex-wrap gap-2"><ReportFiles report={item} locale={locale} /></div>
      </div>}</Part>
    </Block>
  </div>;
}

export default function Tour({ page }: { page: "about" | "start" }) {
  const [cache] = useState(() => new QueryClient());
  const [locale, switchLanguage] = useLanguage();
  const Page = page === "about" ? About : Start;
  return <QueryClientProvider client={cache}>
    <main className="min-block-dvh text-fg">
      <RecoveryBoundary locale={locale}>
        <Masthead tour locale={locale} switchLanguage={switchLanguage} />
        <Page locale={locale} />
      </RecoveryBoundary>
    </main>
  </QueryClientProvider>;
}
