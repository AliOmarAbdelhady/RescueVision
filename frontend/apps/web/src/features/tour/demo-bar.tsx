import type { language } from "@rescuevision/i18n";

// Always visible in the demo, so nobody mistakes it for the real service.
export function DemoBar({ locale }: { locale: ReturnType<typeof language> }) {
  return <aside data-demo="" className="flex items-center justify-between gap-4 border-be border-gold/30 bg-gold/10 px-3 py-1 text-sm sm:px-5 lg:px-8">
    <p>{locale.t("demoBanner")}</p>
    <a href="/start" className="flex min-block-11 shrink-0 items-center font-semibold text-accent">{locale.t("demoSwitch")}</a>
  </aside>;
}
