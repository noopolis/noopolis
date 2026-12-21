// The canvas pane (node editor, wires, ports) and the Add palette beside it.
export { CanvasPane, type CanvasPaneProps } from "./CanvasPane.tsx";
export type { CanvasActions, CanvasGraph, DropPosition, DroppedNode } from "./canvas.ts";
export { Palette, type PaletteProps } from "./Palette.tsx";
export { paletteSections, paletteTabs, togglePalette, type PaletteEntry, type PaletteOptions, type PaletteSection } from "./palette-sections.ts";
export { labelPosition, reserveRoute, roundedPath, wireObstacles, wireRoute, type Box, type Obstacles, type Segment } from "./wire-routing.ts";
export { overviewFrame } from "./overview-frame.ts";
