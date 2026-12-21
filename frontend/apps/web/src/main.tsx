import "./theme.css";
import { createRoot } from "react-dom/client";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { language } from "@rescuevision/i18n";
import { preferredLanguage } from "./routes/appearance";
import { Home } from "./routes/home";
import { incidentSearch } from "./features/incidents/search";

const { locale, dir, t } = language(preferredLanguage());
document.documentElement.lang = locale;
document.documentElement.dir = dir;
document.title = t("appName");

const router = createRouter({ routeTree: createRootRoute({ component: Home, validateSearch: incidentSearch }) });
const container = document.getElementById("root");
if (!container) throw new Error("Missing application root");
createRoot(container).render(<RouterProvider router={router} />);
