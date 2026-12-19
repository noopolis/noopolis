// Anchored docking geometry for V33 panels: downward from top toolbar/header triggers,
// upward from bottom playback triggers, clamped cleanly inside the viewport on desktop, iPad, and phone.

export type DockDirection = "down" | "up";
export type DockAlign = "start" | "end" | "center";

export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export interface DockAnchorInput {
  trigger: RectLike;
  viewport: { width: number; height: number };
  panelWidth: number;
  direction: DockDirection;
  align?: DockAlign;
  margin?: number;
  gap?: number;
  minTop?: number;
  maxBottom?: number;
}

export interface DockAnchorStyle {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
  direction: DockDirection;
}

const PHONE_BREAKPOINT = 600;
const MIN_PANEL_HEIGHT = 160;

/** Computes viewport-clamped anchor coordinates for a docked control panel. */
export function computeDockAnchor(input: DockAnchorInput): DockAnchorStyle {
  const {
    trigger,
    viewport,
    direction,
    align = "start",
    margin = viewport.width <= PHONE_BREAKPOINT ? 10 : 16,
    gap = 0,
    minTop = margin,
    maxBottom = viewport.height - margin,
  } = input;

  const maxWidth = Math.max(200, viewport.width - margin * 2);
  const width = Math.min(input.panelWidth, maxWidth);

  let rawLeft: number;
  if (viewport.width <= PHONE_BREAKPOINT) {
    rawLeft = (viewport.width - width) / 2;
  } else if (align === "end") {
    rawLeft = trigger.right - width;
  } else if (align === "center") {
    rawLeft = trigger.left + (trigger.width - width) / 2;
  } else {
    rawLeft = trigger.left;
  }
  const left = Math.round(Math.max(margin, Math.min(viewport.width - margin - width, rawLeft)));

  if (direction === "down") {
    const top = Math.round(Math.max(minTop, trigger.bottom + gap));
    const maxHeight = Math.max(MIN_PANEL_HEIGHT, Math.round(maxBottom - top));
    return { left, top, width: Math.round(width), maxHeight, direction };
  }

  const bottomEdge = Math.min(maxBottom, trigger.top - gap);
  const bottom = Math.round(Math.max(margin, viewport.height - bottomEdge));
  const maxHeight = Math.max(MIN_PANEL_HEIGHT, Math.round(bottomEdge - minTop));
  return { left, bottom, width: Math.round(width), maxHeight, direction };
}
