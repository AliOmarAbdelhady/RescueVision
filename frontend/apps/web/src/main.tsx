import "./theme.css";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { servedRoot } from "@rescuevision/api";
import { language } from "@rescuevision/i18n";
import { preferredLanguage } from "./routes/appearance";
import { Home } from "./routes/home";
import { incidentSearch } from "./features/incidents/search";

const { locale, dir, t } = language(preferredLanguage());
document.documentElement.lang = locale;
document.documentElement.dir = dir;
document.title = t("appName");

const container = document.getElementById("root");
if (!container) throw new Error("Missing application root");
const page = /^\/(about|start)\/?$/.exec(window.location.pathname)?.[1];
if (page === "about" || page === "start") {
  const Tour = lazy(() => import("./routes/tour"));
  createRoot(container).render(<Suspense fallback={<p role="status">{t("loading")}</p>}><Tour page={page} /></Suspense>);
} else {
  const router = createRouter({
    basepath: servedRoot() || "/", routeTree: createRootRoute({ component: Home, validateSearch: incidentSearch }),
  });
  createRoot(container).render(<RouterProvider router={router} />);
}
