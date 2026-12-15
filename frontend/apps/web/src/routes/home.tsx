import { language } from "@rescuevision/i18n";

export function Home() {
  const { t } = language(navigator.language);
  return (
    <main className="grid min-block-dvh place-items-center bg-surface p-6 text-fg">
      <h1 className="font-display text-3xl">{t("appName")}</h1>
    </main>
  );
}
