import { useState } from "react";
import { language } from "@rescuevision/i18n";
import { Action, RecoveryBoundary } from "@rescuevision/ui";

export function Home() {
  const [locale, setLocale] = useState(() => language(navigator.language));
  function switchLanguage() {
    const next = language(locale.dir === "rtl" ? "en" : "ar");
    document.documentElement.lang = next.locale;
    document.documentElement.dir = next.dir;
    document.title = next.t("appName");
    setLocale(next);
  }
  return (
    <main className="grid min-block-dvh place-items-center bg-surface p-6 text-fg">
      <RecoveryBoundary locale={locale}>
        <div className="grid min-inline-0 gap-6">
          <h1 className="wrap-anywhere font-display text-3xl">{locale.t("appName")}</h1>
          <Action variant="secondary" label={locale.t("language")} onPress={switchLanguage} />
        </div>
      </RecoveryBoundary>
    </main>
  );
}
