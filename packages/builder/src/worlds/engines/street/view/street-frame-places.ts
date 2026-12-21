// Frames a few places of a street world at once (the Team graph overview's household and the places it leans on),
// close enough that their pins show, without opening any of them: the view stays on the whole world.
import { sceneCamera as cityCamera, type Bounds4, type Point } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { StreetUi } from "./street-view-types.ts";

// A pin card is centred on its place and stands mostly above it (scene-labels.ts): the framed anchors keep this much
// room to the sides, above and below, so every card is drawn whole. The widest name ("Herengracht Guild Bank") is 224px.
const PIN = { side: 116, above: 36, below: 24 };
// Never closer than this many home views (buildings next door frame the blocks around them), and never farther than
// the street view's own zoom floor (half the home view), which a narrow phone needs for places far apart.
const MAX_ZOOM = 6, MIN_ZOOM = 0.5;

// The parts of the view other controls cover, in pixels: the World tools on top, the bar or the graph below.
export interface FrameCover { top: number; bottom: number }

export interface FrameContext {
  ui: StreetUi;
  // The world's home frame and height: the zoom counts from them, as the street camera does.
  homeBounds: Bounds4;
  homeHeight: number;
  // The view's size in pixels and what covers it.
  w: number;
  h: number;
  cover: FrameCover;
  building(id: string): StreetBuilding | undefined;
}

/** Sets the camera pose whose clear part shows the pins of these places whole; false when none of them is drawn. */
export function frameStreetPlaces(ids: readonly string[], { ui, homeBounds, homeHeight, w, h, cover, building }: FrameContext): boolean {
  const pinned = ids.filter((id) => building(id)), drawn = pinned.map(building).filter((b): b is StreetBuilding => !!b);
  if (!drawn.length || !w || !h) return false;
  // Each pin hangs where the labels put it: over the place's mapped sign when it has one, else its anchor.
  const at: Point[] = drawn.map((b) => [...((b.roofSign ?? b.parkSign)?.at ?? b.anchor)]);
  const pivot: Point = [0, 1, 2].map((i) => at.reduce((sum, p) => sum + (p[i] ?? 0), 0) / at.length);
  const pose = { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const home = cityCamera(homeBounds, homeHeight, pose, w, h, false, pivot);
  const shown = at.map((p) => home.project(p));
  const x0 = Math.min(...shown.map((p) => p.x)), x1 = Math.max(...shown.map((p) => p.x));
  const y0 = Math.min(...shown.map((p) => p.y)), y1 = Math.max(...shown.map((p) => p.y));
  // The clear part of the view, less the room the cards take round their anchors.
  const top = Math.min(cover.top, h / 2) + PIN.above, bottom = h - Math.min(cover.bottom, h / 2) - PIN.below;
  const left = PIN.side, right = w - PIN.side;
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(
    x1 > x0 ? (right - left) / (x1 - x0) : MAX_ZOOM, y1 > y0 ? (bottom - top) / (y1 - y0) : MAX_ZOOM)));
  // Zooming scales the view about its centre, where the pivot sits; the pan then puts the anchors' middle in the clear part.
  const cx = w / 2, cy = h / 2;
  const mx = cx + zoom * ((x0 + x1) / 2 - cx), my = cy + zoom * ((y0 + y1) / 2 - cy);
  Object.assign(ui, { cityPinned: pinned, cityAnchor: pivot, zoom, orbitPan: { x: (left + right) / 2 - mx, y: (top + bottom) / 2 - my } });
  return true;
}
