import type { language } from "@rescuevision/i18n";

// Names for the map's own buttons, read by screen readers and shown as tooltips.
export function controls(t: ReturnType<typeof language>["t"], label: string) {
  return {
    "Map.Title": label,
    "ScaleControl.Meters": t("mapScaleMetres"),
    "ScaleControl.Kilometers": t("mapScaleKm"),
    "NavigationControl.ZoomIn": t("mapZoomIn"),
    "NavigationControl.ZoomOut": t("mapZoomOut"),
    "NavigationControl.ResetBearing": t("mapNorth"),
    "FullscreenControl.Enter": t("mapFullScreen"),
    "FullscreenControl.Exit": t("mapLeaveFullScreen"),
  };
}
