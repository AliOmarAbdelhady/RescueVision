import { ImageIcon, X } from "lucide-react";
import { useEffect, useState } from "react";
import { intakePhoto, storageOrigin, type Gateway } from "@rescuevision/api";
import { Action } from "@rescuevision/ui";
import { describe, fill } from "../common";
import type { Locale } from "./manage";

interface Props { locale: Locale; ids: string[]; client: Gateway }

function Preview({ client, locale, ids, origin, id }: Props & { origin: string; id: string }) {
  const [url, show] = useState<string>();
  const [failure, fail] = useState<{ error: unknown }>();
  useEffect(() => {
    const controller = new AbortController();
    let local: string | undefined;
    intakePhoto(client, origin, ids, id, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      local = URL.createObjectURL(blob);
      show(local);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) fail({ error });
    });
    return () => {
      controller.abort();
      if (local) URL.revokeObjectURL(local);
    };
  }, [client, origin, ids, id]);
  if (failure) return <p role="alert">{describe(locale, failure.error).message}</p>;
  if (!url) return <p role="status">{locale.t("loading")}</p>;
  return <img src={url} alt={locale.t("intakePhotoAlt")} onError={() => { fail({ error: new Error("decode") }); }} />;
}

export function Photos({ client, locale, ids, origin }: Props & { origin: unknown }) {
  const [selected, select] = useState<string>();
  const storage = storageOrigin(origin);
  if (!storage) return <p role="status">{locale.t("intakePhotoUnavailable")}</p>;
  if (selected && ids.includes(selected)) return <>
    <Action icon={X} compact label={locale.t("intakePhotoClose")} variant="secondary" onPress={() => { select(undefined); }} />
    <Preview key={selected} client={client} locale={locale} origin={storage} ids={ids} id={selected} />
  </>;
  return ids.map((id, index) => <Action icon={ImageIcon} key={id} variant="secondary"
    label={fill(locale.t("intakePhoto"), { number: (index + 1).toLocaleString(locale.locale) })} onPress={() => { select(id); }} />);
}
