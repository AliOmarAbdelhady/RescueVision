import { ListOrdered } from "lucide-react";
import { useMemo, useState } from "react";
import type { language } from "@rescuevision/i18n";
import { Action } from "@rescuevision/ui";
import Canvas, { webgl } from "./canvas";
import { routeLine } from "./features";

interface Props {
  id: string; coordinates: number[][]; unknown: boolean;
  locale: ReturnType<typeof language>; inspect: () => void;
}

export function RouteMap({ id, coordinates, unknown, locale, inspect }: Props) {
  const { t } = locale;
  const [drawn] = useState(webgl);
  const data = useMemo(() => routeLine(id, coordinates), [id, coordinates]);
  return <>
    <p>{t("routeLayer")}</p>
    {unknown && <strong>{t("routeMapUnknown")}</strong>}
    {drawn && data ? <Canvas data={data} locale={locale} label={t("routeLayer")} select={inspect} /> :
      <p role="status">{t("mapUnavailable")}</p>}
    <Action icon={ListOrdered} variant="secondary" label={t("showRouteList")} onPress={inspect} />
  </>;
}
