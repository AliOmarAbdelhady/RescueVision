import { Scan } from "lucide-react";
import { viewport } from "@rescuevision/api";
import { Command, Invalid } from "@rescuevision/ui";
import { ascii, describe } from "../common";
import { edges, type Locale } from "./manage";

export function Area({ locale, label, apply }: { locale: Locale; label: string; apply: (bbox: string) => void }) {
  const { t } = locale;
  const fields = edges(t);
  return <Command icon={Scan} locale={locale} label={label} inputs={fields} after={() => Promise.resolve()}
      describe={(error, keys) => describe(locale, error, keys)} run={values => {
        const box = viewport.safeParse(fields.map(field => ascii(values[field.key])).join(","));
        if (!box.success) throw new Invalid({ east: t("positionBounds") });
        apply(box.data);
        return Promise.resolve(t("done"));
      }} />;
}
