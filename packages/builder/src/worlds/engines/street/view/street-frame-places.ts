// Frames a few places of a street world at once (the Team graph overview's household and the places it leans on),
// close enough that their pins show, without opening any of them: the view stays on the whole world.
import { sceneCamera as cityCamera, placeBounds, type Bounds4 } from "../../../shared/layout/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { StreetUi } from "./street-view-types.ts";

// The places' box grows by this share on each side, so a pin over a building's roof stays inside the view.
const MARGIN = 0.12;
// Never closer than this many home views: buildings next door frame the blocks around them.
const MAX_ZOOM = 6;

export interface FrameContext {
  ui: StreetUi;
  // The world's home frame and height: the zoom counts from them, as the street camera does.
  homeBounds: Bounds4;
  homeHeight: number;
  // The view's size in pixels, and how much of its bottom something else covers (the graph over a phone's Split).
  w: number;
  h: number;
  bottom: number;
  building(id: string): StreetBuilding | undefined;
}

/** Sets the camera pose that frames the buildings of these places; false when none of them is drawn. */
export function frameStreetPlaces(ids: readonly string[], { ui, homeBounds, homeHeight, w, h: whole, bottom, building }: FrameContext): boolean {
  const h = whole - Math.max(0, Math.min(bottom, whole / 2));
  const pinned = ids.filter((id) => building(id)), drawn = pinned.map(building).filter((b): b is StreetBuilding => !!b);
  if (!drawn.length || !w || !h) return false;
  const boxes = drawn.map(placeBounds);
  const l = Math.min(...boxes.map((b) => b[0])), r = Math.max(...boxes.map((b) => b[1]));
  const n = Math.min(...boxes.map((b) => b[2])), f = Math.max(...boxes.map((b) => b[3]));
  const dx = (r - l) * MARGIN, dz = (f - n) * MARGIN, tall = Math.max(...drawn.map((b) => b.shell.base + b.shell.height));
  const pose = { ...ui, zoom: 1, orbitPan: { x: 0, y: 0 } };
  const near = cityCamera([l - dx, r + dx, n - dz, f + dz], tall, pose, w, h);
  const home = cityCamera(homeBounds, homeHeight, pose, w, whole);
  Object.assign(ui, { cityPinned: pinned, cityAnchor: [...near.center], zoom: Math.min(MAX_ZOOM, Math.max(1, near.fit / home.fit)), orbitPan: { x: 0, y: (h - whole) / 2 } });
  return true;
}
