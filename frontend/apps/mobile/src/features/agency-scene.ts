import { createContext } from "react";
import type { Wallpaper } from "../appearance";

export const AgencyScene = createContext<(value?: Wallpaper) => void>(() => undefined);
