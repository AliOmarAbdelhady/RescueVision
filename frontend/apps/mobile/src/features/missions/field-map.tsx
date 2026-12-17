import { lazy } from "react";

// Load native bindings only inside the mission recovery boundary.
export default lazy(() => import("./native-map"));
