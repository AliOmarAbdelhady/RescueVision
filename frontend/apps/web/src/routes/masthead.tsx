import { useState, type RefObject } from "react";
import { language } from "@rescuevision/i18n";
import { Bearing, Action, Picture } from "@rescuevision/ui";
import { CirclePlay, Globe2 } from "lucide-react";
import { useEarly } from "../features/tour/keep";
import { Appearance, preferredLanguage, remember } from "./appearance";

type Locale = ReturnType<typeof language>;

export function useLanguage() {
  const [locale, setLocale] = useState(() => language(preferredLanguage()));
  function switchLanguage() {
    const next = language(locale.dir === "rtl" ? "en" : "ar");
    document.documentElement.lang = next.locale;
    document.documentElement.dir = next.dir;
    document.title = next.t("appName");
    remember("locale", next.locale);
    setLocale(next);
  }
  return [locale, switchLanguage] as const;
}

export function Wordmark({ locale }: { locale: Locale }) {
  return <span>{locale.t("brandFirst")}<span className="text-wordmark">{locale.t("brandSecond")}</span></span>;
}

// The same bar on the console and on the public pages. The title is a link home there.
export function Masthead({ locale, switchLanguage, settings, tour }: {
  locale: Locale; switchLanguage: () => void; settings?: RefObject<HTMLDialogElement | null>; tour?: boolean;
}) {
  useEarly(!tour && window.location.pathname === "/");
  const mark = <>
    <span data-mark="" className="relative grid block-8 inline-8 shrink-0 place-items-center sm:block-10 sm:inline-10">
      <Bearing />
      <Picture src="/iris.webp" className="block-full inline-full" alt="" />
    </span>
    <Wordmark locale={locale} />
  </>;
  return <header className="relative flex flex-wrap items-center justify-between gap-3 px-3 py-3 sm:px-5 lg:px-8">
    <h1 className="flex items-center gap-2 font-display text-xl sm:gap-3 sm:text-2xl font-bold uppercase tracking-tight">
      {tour ? <a href="/" aria-label={locale.t("backHome")} className="flex items-center gap-2 sm:gap-3">{mark}</a> : mark}
    </h1>
    {/* A phone has no room beside the tools, so the link takes its own full row there. */}
    {!tour && <a href="/about" data-about="" className="order-last flex min-block-11 inline-full items-center justify-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-4 text-sm font-semibold text-accent hover:bg-accent/20 sm:order-none sm:ms-auto sm:inline-auto">
      <CirclePlay aria-hidden className="block-4.5 inline-4.5 shrink-0" />{locale.t("aboutLink")}
    </a>}
    <div data-lens="tools" className="flex items-center gap-1 text-fg-muted">
      <Action icon={Globe2} variant="secondary" label={locale.t("language")} onPress={switchLanguage} />
      <Appearance locale={locale} panel={settings} switchLanguage={switchLanguage} />
    </div>
  </header>;
}
