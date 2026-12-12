// @noopolis/ui: the design system's plain helpers (icon outlines and painting, escaping, counts, tones, themes,
// canvas palettes, tooltips). No JSX and no domain imports, so plain Node can load it. Components: @noopolis/ui/react.
export { drawIcons, esc, iconMarkup, iconPaths, paintIcon, type IconName } from "./icons/index.ts";
export { count, palettes, robotFaces } from "./foundations/text.ts";
export { tones, worldActionTone, type Tone } from "./foundations/tones.ts";
export { applyTheme, isTheme, readTheme, THEME_STORAGE_KEY, themes, toggleTheme, type Theme } from "./foundations/theme.ts";
export { layoutPreviewTones, minimapTones, moltnetTones, trafficHeatmapTones, type MinimapPalette, type TrafficHeatmapPalette } from "./tokens/canvas-colors.ts";
export { installTooltips, tipPosition, TOOLTIP_DELAY_MS } from "./foundations/tooltip.ts";
