import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { servedRoot } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { Skeleton, RecoveryBoundary } from "@rescuevision/ui";
import { preferredLanguage } from "./routes/appearance";
import { Home } from "./routes/home";
import { incidentSearch } from "./features/incidents/search";

const words = language(preferredLanguage());
const { locale, dir, t } = words;
document.documentElement.lang = locale;
document.documentElement.dir = dir;
document.title = t("appName");

// A weak phone connection can lose one file of the page. Load the page once more, not forever.
window.addEventListener("vite:preloadError", () => {
  const [load] = performance.getEntriesByType("navigation");
  if (!(load instanceof PerformanceNavigationTiming) || load.type !== "reload") window.location.reload();
});

const container = document.getElementById("root");
if (!container) throw new Error("Missing application root");
const page = /^\/(about|start)\/?$/.exec(window.location.pathname)?.[1];
if (page === "about" || page === "start") {
  const Tour = lazy(() => import("./routes/tour"));
  createRoot(container).render(<RecoveryBoundary locale={words}>
    <Suspense fallback={<Skeleton shape="media" label={t("loading")} />}><Tour page={page} /></Suspense>
  </RecoveryBoundary>);
} else {
  const router = createRouter({
    basepath: servedRoot() || "/", routeTree: createRootRoute({ component: Home, validateSearch: incidentSearch }),
  });
  createRoot(container).render(<RouterProvider router={router} />);
}
