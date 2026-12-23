import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { servedRoot } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { RecoveryBoundary } from "@rescuevision/ui";
import { preferredLanguage } from "./routes/appearance";
import { Masthead } from "./routes/masthead";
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
  // A smaller file than the page, asked for at the same moment, so the layout is there first.
  const TourGhost = lazy(async () => {
    const [ghost] = await Promise.all([import("./features/tour/ghost"), import("./routes/tour.css")]);
    return { default: ghost.TourGhost };
  });
  createRoot(container).render(<RecoveryBoundary locale={words}>
    <Suspense fallback={<main className="min-block-dvh text-fg"><Masthead tour locale={words} switchLanguage={() => undefined} /><Suspense fallback={null}><TourGhost page={page} locale={words} /></Suspense></main>}><Tour page={page} /></Suspense>
  </RecoveryBoundary>);
} else {
  const router = createRouter({
    basepath: servedRoot() || "/", routeTree: createRootRoute({ component: Home, validateSearch: incidentSearch }),
  });
  createRoot(container).render(<RouterProvider router={router} />);
}
