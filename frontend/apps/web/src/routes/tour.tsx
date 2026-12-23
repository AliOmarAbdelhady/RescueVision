import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { BookOpen, CirclePlay, Presentation, Smartphone, UsersRound } from "lucide-react";
import type { PublicFiles } from "@rescuevision/api";
import { fill, type language } from "@rescuevision/i18n";
import { Picture, RecoveryBoundary, Skeleton } from "@rescuevision/ui";
import { day, FilmFiles, megabytes, ReportFiles, SlideFiles } from "../features/tour/downloads";
import { useFiles } from "../features/tour/files";
import { Film, type FilmControl } from "../features/tour/film";
import { People } from "../features/tour/people";
import { Slides, useDeck } from "../features/tour/slides";
import { AboutLead, aboutPage, AppGhost, Block, BookGhost, FilmFilesGhost, FilmGhost, Keep, SlideFilesGhost, SlidesGhost, StartLead, startPage, strong } from "../features/tour/frame";
import { Masthead, useLanguage } from "./masthead";
import "./appearance.css";
import "./actions.css";
import "./surfaces.css";
import "./tour.css";

type Locale = ReturnType<typeof language>;
const START = "https://rescuevision.app/start";
const typed = START.replace("https://", "");
function Part<T>({ value, pending, locale, children, wait }: { wait: ReactNode; value: T | undefined; pending: boolean; locale: Locale; children: (value: T) => ReactNode }) {
  if (value !== undefined) return children(value);
  return pending ? <Skeleton label={locale.t("loading")}>{wait}</Skeleton> : <p role="status">{locale.t("filesMissing")}</p>;
}

function AppDownload({ android, locale }: { android: NonNullable<PublicFiles["android"]>; locale: Locale }) {
  const { t } = locale;
  return <>
    <a href={android.url} download className={strong}><Smartphone aria-hidden className="block-5 inline-5 shrink-0" />{t("appAndroid")}</a>
    <p className="text-sm text-fg-muted">{t("appAndroidHint")}</p>
    <p className="text-sm text-fg-muted">{fill(t("fileFacts"), { version: android.version, size: megabytes(locale, android.bytes), date: day(locale, android.updated) })}</p>
  </>;
}

const order = ["film", "slides", "scan", "people", "app", "files"];

// One show, moved with the arrow keys or a presenter's clicker: the film, every slide,
// the code, then the rest. Full screen covers the whole show, so it stays on between parts.
function useShow(deck: ReturnType<typeof useDeck>, filmRef: RefObject<FilmControl | null>) {
  const root = useRef<HTMLDivElement>(null);
  const [current, mark] = useState("film");
  const latest = useRef({ part: "film", until: 0 });
  const move = useCallback((by: number) => {
    const target = order[order.indexOf(latest.current.part) + by];
    const box = target && root.current?.querySelector<HTMLElement>("#" + target);
    if (!box) return;
    // While the page glides there, what passes by does not count.
    latest.current = { part: target, until: performance.now() + 1200 };
    mark(target);
    if (target === "film") filmRef.current?.play();
    else filmRef.current?.pause();
    window.requestAnimationFrame(() => {
      box.focus({ preventScroll: true });
      if (!document.fullscreenElement) box.scrollIntoView({ behavior: "smooth", block: target === "people" || target === "files" ? "start" : "center" });
    });
  }, [filmRef]);
  const { step, go } = deck;
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const end = { Home: 0, End: Infinity }[event.key];
      if (end !== undefined && latest.current.part === "slides" && !event.defaultPrevented) {
        event.preventDefault();
        go(end);
        return;
      }
      const by = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[event.key] ?? (event.key === " " && document.fullscreenElement && latest.current.part !== "film" ? 1 : undefined);
      if (!by || event.defaultPrevented && !(event.target instanceof HTMLInputElement && event.target.type === "range")) return;
      if (event.altKey || event.ctrlKey || event.metaKey || (event.target instanceof HTMLElement && event.target.closest("[role=menu], [data-volume], dialog, textarea"))) return;
      event.preventDefault();
      if (latest.current.part !== "slides" || !step(by)) move(by);
    };
    window.addEventListener("keydown", press);
    return () => { window.removeEventListener("keydown", press); };
  }, [go, move, step]);
  // Full screen does not scroll the page behind it. Come back to the part people were in.
  useEffect(() => {
    const leave = () => {
      if (document.fullscreenElement) return;
      latest.current.until = performance.now() + 1200;
      root.current?.querySelector("#" + latest.current.part)?.scrollIntoView({ block: "center" });
    };
    document.addEventListener("fullscreenchange", leave);
    return () => { document.removeEventListener("fullscreenchange", leave); };
  }, []);
  // Scrolling by hand also decides which part the keys work on: the one in the middle.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !root.current) return;
    const observer = new IntersectionObserver(rows => {
      const seen = rows.find(({ isIntersecting }) => isIntersecting)?.target.id;
      if (!seen || document.fullscreenElement || performance.now() < latest.current.until) return;
      latest.current = { part: seen, until: 0 };
      mark(seen);
    }, { rootMargin: "-50% 0px -50% 0px" });
    for (const part of root.current.querySelectorAll("section[id]")) observer.observe(part);
    return () => { observer.disconnect(); };
  }, []);
  return { root, current, move };
}

function About({ locale }: { locale: Locale }) {
  const { t } = locale;
  const files = useFiles();
  const part = { pending: files.isLoading, locale };
  const player = useRef<FilmControl>(null);
  const deck = useDeck(files.data?.slides?.count ?? 1);
  const { root, current, move } = useShow(deck, player);
  return <div ref={root} data-show={current} className={aboutPage}>
    <AboutLead locale={locale} />
    <Block id="film" icon={CirclePlay} title={t("filmTitle")}>
      <Part {...part} wait={<FilmGhost />} value={files.data?.film}>{film => <Film film={film} keep={files.data} locale={locale} control={player} keys={current === "film"} start onNext={() => { move(1); }} />}</Part>
    </Block>
    <Block id="slides" icon={Presentation} title={t("slidesTitle")}>
      <Part {...part} wait={<SlidesGhost locale={locale} />} value={files.data?.slides}>{slides => <Slides slides={slides} locale={locale} deck={deck} onEdge={move} />}</Part>
    </Block>
    <Block id="scan" icon={Smartphone} title={t("scanTitle")}>
      <div className="grid items-center gap-6 md:grid-cols-2">
        <Picture src="/start-qr.svg" alt={fill(t("scanCode"), { address: START })} className="mx-auto aspect-square inline-full max-inline-md rounded-xl bg-white p-3" />
        <div className="grid justify-items-start gap-4">
          <p className="text-lg">{t("scanLead")}</p>
          <bdi dir="ltr" className="font-mono text-lg font-medium text-accent">{typed}</bdi>
          <a href="/start" className={strong}>{t("scanOpen")}</a>
        </div>
      </div>
    </Block>
    <PeopleBlock locale={locale} />
    <AppBlock locale={locale} files={files} />
    <Block id="files" icon={BookOpen} title={t("filesTitle")}>
      <Part {...part} wait={<FilmFilesGhost locale={locale} />} value={files.data?.film}>{film => <Keep first title={t("filmTitle")}><FilmFiles film={film} locale={locale} /></Keep>}</Part>
      <Part {...part} wait={<SlideFilesGhost locale={locale} />} value={files.data?.slides}>{slides => <Keep title={t("slidesTitle")}><SlideFiles slides={slides} locale={locale} /></Keep>}</Part>
      <Part {...part} wait={<BookGhost locale={locale} />} value={files.data?.report}>{report => <Book report={report} locale={locale} />}</Part>
    </Block>
  </div>;
}

function Book({ report, locale }: { report: NonNullable<PublicFiles["report"]>; locale: Locale }) {
  const { t } = locale;
  return <div className="grid gap-3 border-bs border-border pbs-4">
    <h3 className="font-semibold">{t("bookTitle")}</h3>
    <p className="text-sm text-fg-muted">{fill(t("filesUpdated"), { date: day(locale, report.updated) })}</p>
    <a href={report.pdf} target="_blank" rel="noreferrer" className={strong}><BookOpen aria-hidden className="block-5 inline-5 shrink-0" />{t("bookRead")}</a>
    <div className="flex flex-wrap gap-2"><ReportFiles report={report} locale={locale} /></div>
  </div>;
}

function PeopleBlock({ locale }: { locale: Locale }) {
  return <Block id="people" icon={UsersRound} title={locale.t("demoPeople")} lead={locale.t("demoPeopleHint")}><People locale={locale} /></Block>;
}

function AppBlock({ locale, files }: { locale: Locale; files: ReturnType<typeof useFiles> }) {
  return <Block id="app" icon={Smartphone} title={locale.t("appTitle")}>
    <Part pending={files.isLoading} locale={locale} wait={<AppGhost locale={locale} />} value={files.data?.android}>{app => <AppDownload android={app} locale={locale} />}</Part>
    <p className="border-bs border-border pbs-4 text-sm text-fg-muted">{locale.t("appIos")}</p>
  </Block>;
}

// Where the code leads. Made for a phone held in one hand.
function Start({ locale }: { locale: Locale }) {
  const { t } = locale;
  const files = useFiles();
  const part = { pending: files.isLoading, locale };
  const { film, slides, report } = files.data ?? {};
  const deck = useDeck(slides?.count ?? 1);
  return <div className={startPage}>
    <StartLead locale={locale} />
    <PeopleBlock locale={locale} />
    <AppBlock locale={locale} files={files} />
    <Block id="files" icon={BookOpen} title={t("filesTitle")}>
      <Part {...part} wait={<FilmFilesGhost watch locale={locale} />} value={film}>{item => <div className="grid gap-3">
        <h3 className="font-semibold">{t("filmTitle")}</h3><Film film={item} locale={locale} />
        <div className="flex flex-wrap gap-2"><FilmFiles film={item} locale={locale} /></div>
      </div>}</Part>
      <Part {...part} wait={<SlideFilesGhost watch locale={locale} />} value={slides}>{item => <div className="grid gap-3 border-bs border-border pbs-4">
        <h3 className="font-semibold">{t("slidesTitle")}</h3><Slides slides={item} locale={locale} deck={deck} />
        <div className="flex flex-wrap gap-2"><SlideFiles slides={item} locale={locale} /></div>
      </div>}</Part>
      <Part {...part} wait={<BookGhost locale={locale} />} value={report}>{item => <Book report={item} locale={locale} />}</Part>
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
