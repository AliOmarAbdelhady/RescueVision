import { BellRing } from "lucide-react";
import type { ReactNode } from "react";
import { Bone } from "@rescuevision/ui";
import { Pending, type Locale } from "../common";

// The line above the console. It keeps one height, so an alert that arrives moves nothing below it.
// A phone stacks an alert in three lines and a button, so the wait takes that much room there.
export function AlertStrip({ locale, children }: { locale: Locale; children: ReactNode }) {
  const { t } = locale;
  return <section data-feed="" className="flex min-block-14.5 min-inline-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-glass px-4 py-1.5 max-sm:has-data-skeleton:min-block-32.5 max-sm:has-data-skeleton:py-1" aria-label={t("alertActive")}>
    <h2 className="flex items-center gap-2 font-semibold max-sm:basis-full"><BellRing aria-hidden className="block-5 inline-5 text-gold" />{t("alertActive")}</h2>
    {children}
  </section>;
}

export function AlertStripWait() { return <p className="min-inline-0 font-semibold"><Bone size="xl" /></p>; }
export function AlertStripGhost({ locale }: { locale: Locale }) {
  return <AlertStrip locale={locale}><Pending locale={locale}><AlertStripWait /></Pending></AlertStrip>;
}
