import { Download, type LucideIcon } from "lucide-react";
import type { PublicFiles } from "@rescuevision/api";
import { fill, type language } from "@rescuevision/i18n";

type Locale = ReturnType<typeof language>;
export const day = (locale: Locale, date: string) => new Date(date + "T12:00:00Z").toLocaleDateString(locale.locale, { dateStyle: "medium" });
export const megabytes = (locale: Locale, bytes: number) => (bytes / 1e6).toLocaleString(locale.locale, { maximumFractionDigits: bytes < 1e7 ? 1 : 0 });

export function Save({ locale, href, name, bytes, icon: Icon = Download }: {
  locale: Locale; href: string; name: string; bytes: number; icon?: LucideIcon;
}) {
  const size = megabytes(locale, bytes);
  return <a href={href} download data-save="" aria-label={fill(locale.t("saveLabel"), { name, size })}
    className="flex min-block-11 items-center gap-2 rounded-lg border border-border bg-field/55 px-3 text-sm font-medium hover:border-accent">
    <Icon aria-hidden className="block-4.5 inline-4.5 shrink-0 text-accent" />{name}
  </a>;
}

export function FilmFiles({ film, locale }: { film: NonNullable<PublicFiles["film"]>; locale: Locale }) {
  return <>
    <Save locale={locale} href={film.best} name={locale.t("saveFilmBest")} bytes={film.best_bytes} />
    <Save locale={locale} href={film.url} name={locale.t("saveFilm")} bytes={film.bytes} />
  </>;
}
export function SlideFiles({ slides, locale }: { slides: NonNullable<PublicFiles["slides"]>; locale: Locale }) {
  return <>
    <Save locale={locale} href={slides.url} name={locale.t("savePptx")} bytes={slides.bytes} />
    <Save locale={locale} href={slides.pdf} name={locale.t("savePdf")} bytes={slides.pdf_bytes} />
  </>;
}
export function ReportFiles({ report, locale }: { report: NonNullable<PublicFiles["report"]>; locale: Locale }) {
  return <>
    <Save locale={locale} href={report.url} name={locale.t("saveDocx")} bytes={report.bytes} />
    <Save locale={locale} href={report.pdf} name={locale.t("savePdf")} bytes={report.pdf_bytes} />
  </>;
}
