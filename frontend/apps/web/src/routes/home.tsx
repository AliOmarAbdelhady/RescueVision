import { Administration } from "../features/admin/administration";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { browserGateway } from "@rescuevision/api";
import { Incidents } from "../features/incidents/incidents";
import { InboxPanel } from "../features/inbox/inbox";
import { Account } from "../features/account/account";
import { useState } from "react";
import { language } from "@rescuevision/i18n";
import { Action, RecoveryBoundary } from "@rescuevision/ui";

export function Home() {
  const [cache] = useState(() => new QueryClient());
  const [client] = useState(browserGateway);
  const [locale, setLocale] = useState(() => language(navigator.language));
  function switchLanguage() {
    const next = language(locale.dir === "rtl" ? "en" : "ar");
    document.documentElement.lang = next.locale;
    document.documentElement.dir = next.dir;
    document.title = next.t("appName");
    setLocale(next);
  }
  return (
    <QueryClientProvider client={cache}>
    <main className="min-block-dvh bg-surface px-4 py-6 text-fg">
      <RecoveryBoundary locale={locale}>
        <header className="mx-auto flex max-inline-5xl flex-wrap items-center justify-between gap-4 border-be border-fg-muted pbe-6">
          <h1 className="wrap-anywhere font-display text-3xl">{locale.t("appName")}</h1>
          <Action variant="secondary" label={locale.t("language")} onPress={switchLanguage} />
        </header>
        <div className="mx-auto my-8 grid min-inline-0 max-inline-md gap-4">
          <p className="text-sm font-semibold text-fg-muted">{locale.t("consoleName")}</p>
          <Account client={client} locale={locale}>
            {user => <RecoveryBoundary key={user.id} locale={locale}>
              <InboxPanel client={client} user={user} locale={locale} />
              <Incidents client={client} user={user} locale={locale} />
              <Administration client={client} user={user} locale={locale} />
            </RecoveryBoundary>}
          </Account>
        </div>
      </RecoveryBoundary>
    </main>
    </QueryClientProvider>
  );
}
