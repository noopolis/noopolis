// The design system's plain helpers: icon outlines and painting, escaping, counts and page flags. No domain
// imports and no JSX, so Node can load it behind the simulation; React components are in ./components.ts.
export { drawIcons, esc, iconMarkup, iconPaths, paintIcon, type IconName } from "./icons.ts";
export { count, palettes, robotFaces } from "./text.ts";
export { tones, worldActionTone, type Tone } from "./tones.ts";
export { applyTheme, isTheme, readTheme, THEME_STORAGE_KEY, themes, toggleTheme, type Theme } from "./theme.ts";
export { layoutPreviewTones, minimapTones, trafficHeatmapTones, type MinimapPalette, type TrafficHeatmapPalette } from "./canvas-colors.ts";
export { installTooltips, tipPosition, TOOLTIP_DELAY_MS } from "./tooltip.ts";
