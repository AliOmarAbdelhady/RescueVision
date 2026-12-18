import { Bearing } from "@rescuevision/ui";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Moon, Settings2, Sun, X } from "lucide-react";
import type { language } from "@rescuevision/i18n";

const themes = ["dark", "light"] as const;

function useTheme() {
  const name = "theme";
  const options = themes;
  const key = "rescuevision." + name;
  const [current, setCurrent] = useState<typeof themes[number]>(() => {
    let stored: string | null | undefined;
    try {
      stored = localStorage.getItem(key);
    } catch {
      stored = document.documentElement.dataset[name];
    }
    return options.find(option => option === stored) ?? options[0];
  });

  useLayoutEffect(() => {
    document.documentElement.dataset[name] = current;
  }, [current, name]);

  function choose(next: typeof themes[number]) {
    setCurrent(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Preserve the choice for this document when persistent storage is blocked.
      document.documentElement.dataset[name] = next;
    }
  }

  return [current, choose] as const;
}

export function Appearance({ locale }: { locale: ReturnType<typeof language> }) {
  const { t } = locale;
  const [theme, choose] = useTheme();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  return <>
    {createPortal(<div key={theme} aria-hidden data-scenery="" />, document.body)}
    <button type="button" aria-label={t("appearanceSettings")} title={t("appearanceSettings")}
      aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); }}
      className="grid block-11 inline-11 place-items-center rounded-md">
      <Settings2 aria-hidden className="block-5 inline-5" />
    </button>
    <dialog ref={dialog} aria-labelledby={heading} data-appearance=""
      className="m-auto inline-11/12 max-inline-auth rounded-xl border border-border bg-surface-raised/90 p-5 text-fg shadow-rim backdrop-blur-panel sm:p-6">
      <Bearing />
      <div className="flex items-center justify-between gap-3 pbe-4">
        <h2 id={heading} className="text-xl font-semibold">{t("appearanceSettings")}</h2>
        <button type="button" aria-label={t("closeSettings")} onClick={() => { dialog.current?.close(); }}
          className="grid block-11 inline-11 shrink-0 place-items-center rounded-full">
          <X aria-hidden className="block-5 inline-5" />
        </button>
      </div>
      <fieldset aria-labelledby={heading} className="grid min-inline-0 grid-cols-2 gap-3">
        {themes.map(value => {
          const Icon = value === "dark" ? Moon : Sun;
          return <label key={value} className="grid min-inline-0 cursor-pointer gap-4 rounded-lg border border-border bg-surface p-4 has-checked:border-accent has-checked:bg-accent/10">
            <span className="flex items-center justify-between gap-2">
              <Icon aria-hidden className="block-5 inline-5 text-accent" />
              <input type="radio" name="appearance" value={value} checked={theme === value} onChange={() => { choose(value); }}
                className="block-4 inline-4 cursor-pointer accent-accent" />
            </span>
            <span className="wrap-anywhere text-sm font-semibold">{t(value === "dark" ? "darkMode" : "lightMode")}</span>
          </label>;
        })}
      </fieldset>
    </dialog>
  </>;
}
