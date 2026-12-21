import { Search } from "lucide-react";
import { useState } from "react";
import { Action, Field } from "@rescuevision/ui";
import type { Locale } from "./manage";

// Search runs when the person asks for it, not on every key.
export function Find({ locale, label, find }: { locale: Locale; label: string; find: (q: string | undefined) => void }) {
  const [value, type] = useState("");
  return <form role="search" aria-label={label} className="flex min-inline-0 flex-wrap items-end gap-2" onSubmit={event => {
    event.preventDefault();
    find(value.trim() || undefined);
  }}>
    <div className="min-inline-0 flex-1"><Field label={label} value={value} maxLength={100} onChange={next => {
      type(next);
      if (!next.trim()) find(undefined);
    }} /></div>
    <Action icon={Search} compact submit variant="secondary" label={locale.t("searchAction")} onPress={() => undefined} />
  </form>;
}
