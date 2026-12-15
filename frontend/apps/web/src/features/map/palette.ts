interface Palette { surface: string; accent: string; ink: string }
declare const __MAP_PALETTES__: { light: Palette; dark: Palette };

export function palette(theme?: string) {
  return theme === "light" ? __MAP_PALETTES__.light : __MAP_PALETTES__.dark;
}
