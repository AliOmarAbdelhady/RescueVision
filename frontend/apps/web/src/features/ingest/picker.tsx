import { FileWarning, ListPlus, X, FolderUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { language } from "@rescuevision/i18n";
import { Action, FilesField } from "@rescuevision/ui";
import { fill } from "../common";
import { entriesOf, fromEntries, fromFiles, type Selection } from "./selection";

type Locale = ReturnType<typeof language>;
export function size(locale: Locale, bytes: number) {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
  const step = Math.min(units.length - 1, bytes > 0 ? Math.floor(Math.log(bytes) / Math.log(1024)) : 0);
  return (bytes / 1024 ** step).toLocaleString(locale.locale, { style: "unit", unit: units[step], unitDisplay: "short", maximumFractionDigits: 1 });
}
const page = 25;

export function LeftOut({ skipped, locale }: { skipped: Selection["skipped"]; locale: Locale }) {
  const { t } = locale;
  const [open, toggle] = useState(false);
  const [shown, show] = useState(page);
  if (!skipped.length) return null;
  return <>
    <Action icon={FileWarning} variant="secondary" expanded={open} label={fill(t("ingestLeftOut"), { count: skipped.length.toLocaleString(locale.locale) })}
      onPress={() => { toggle(!open); }} />
    {open && <ul className="grid min-inline-0 gap-2 text-sm">
      {skipped.slice(0, shown).map((item, index) => <li key={index} className="wrap-anywhere border-s-2 border-field-edge ps-3">
        <bdi>{item.path}</bdi> · {t(`skip_${item.reason}`)}
      </li>)}
    </ul>}
    {open && skipped.length > shown && <Action icon={ListPlus} variant="secondary" label={t("more")} onPress={() => { show(shown + page); }} />}
  </>;
}

// Folders, archives and files. Dropping is a shortcut, the two fields do the same by keyboard.
export function Picker({ locale, disabled, choose }: { locale: Locale; disabled?: boolean; choose: (selection: Selection) => void }) {
  const { t } = locale;
  const [found, count] = useState<number>();
  const [over, hover] = useState(false);
  const [failed, fail] = useState(false);
  const reading = useRef<AbortController | null>(null);
  useEffect(() => () => { reading.current?.abort(); }, []);
  const busy = found !== undefined;
  function drop(transfer: DataTransfer) {
    const entries = entriesOf(transfer);
    if (!entries.length || reading.current) return;
    const controller = new AbortController();
    reading.current = controller;
    fail(false);
    count(0);
    fromEntries(entries, controller.signal, count).then(choose, () => {
      if (!controller.signal.aborted) fail(true);
    }).finally(() => { reading.current = null; count(undefined); });
  }
  return <div data-over={over || undefined}
    className="grid min-inline-0 gap-4 rounded-xl border border-dashed border-field-edge bg-field p-5 data-over:border-accent"
    onDragOver={event => { event.preventDefault(); if (!disabled) hover(true); }}
    onDragLeave={() => { hover(false); }}
    onDrop={event => {
      event.preventDefault();
      hover(false);
      if (!disabled) drop(event.dataTransfer);
    }}>
    <p className="flex items-center gap-3"><FolderUp aria-hidden className="block-6 inline-6 shrink-0 text-accent" />{t("ingestDrop")}</p>
    <div className="grid min-inline-0 gap-4 sm:grid-cols-2">
      <FilesField label={t("ingestFiles")} disabled={disabled === true || busy} choose={files => { fail(false); choose(fromFiles(files)); }} />
      <FilesField folder label={t("ingestFolder")} disabled={disabled === true || busy} choose={files => { fail(false); choose(fromFiles(files)); }} />
    </div>
    {busy && <div className="flex flex-wrap items-center gap-3">
      <p role="status">{fill(t("ingestReading"), { count: found.toLocaleString(locale.locale) })}</p>
      <Action icon={X} variant="secondary" label={t("cancel")} onPress={() => { reading.current?.abort(); }} />
    </div>}
    {failed && <p role="alert">{t("ingestReadFailed")}</p>}
  </div>;
}
