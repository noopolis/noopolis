import { cutawayAmount, cutawayBuilder, type CutawayOwners } from "../../../shared/three/city-cutaway.ts";
import { floorNavigation } from "../../../shared/view/floor-navigation.ts";
import { floorSection } from "../../../shared/layout/floor-architecture.ts";
import { cityWallContours } from "../../../shared/view/city-wall-contours.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { LocalStairs } from "../../../shared/layout/indoor-walk.ts";
import { fromOrigin, toWorld } from "../../../shared/layout/place-frame.ts";
import { levelHeightAt } from "../../../shared/layout/vertical-links.ts";
import type { BackdropFocus } from "../../../shared/three/city-mesh.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { StreetUi } from "./street-view-types.ts";

// The mesh builder numbers a floor's stairs, though the walking layout does not name the index.
const hasIndex = (stairs: LocalStairs): stairs is LocalStairs & { index: number } => "index" in stairs && typeof stairs.index === "number";
const numbered = (stairs: LocalStairs | undefined): (LocalStairs & { index: number }) | null => stairs && hasIndex(stairs) ? stairs : null;

// The building the cutaway opens: the one pointed at, the view's own or the one open last, else the nearest to the
// middle of the view; none when even that stands far off. Flying away keeps the last one while it stays nearer.
export function cutawayTarget(view: SceneCamera, buildings: Iterable<StreetBuilding>,
  { pointed, target, previous }: Record<"pointed" | "target" | "previous", StreetBuilding | undefined>, flying: boolean,
  following: boolean): StreetBuilding | null | undefined {
  if (following) return pointed;
  const distance = (b: StreetBuilding): number => {
    if (b.frame?.customLevels && b.frame.levels.length >= 2) {
      const a = view.project([b.x, b.frame.levels[0]!, b.z]);
      const c = view.project([b.x, b.frame.levels.at(-1)!, b.z]);
      const dx = c.x - a.x, dy = c.y - a.y, len2 = dx * dx + dy * dy;
      const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((view.w / 2 - a.x) * dx + (view.h / 2 - a.y) * dy) / len2)) : 0;
      return Math.hypot(a.x + t * dx - view.w / 2, a.y + t * dy - view.h / 2);
    }
    const p = view.project([b.x, b.shell.base, b.z]);
    return Math.hypot(p.x - view.w / 2, p.y - view.h / 2);
  };
  let near: StreetBuilding | null | undefined = pointed || target || previous;
  if (flying && previous && near && distance(previous) + 8 < distance(near)) near = previous;
  if (!near || distance(near) > Math.hypot(view.w, view.h) * .55)
    near = [...buildings].reduce<StreetBuilding | null>((best, b) => !best || distance(b) < distance(best) ? b : best, null);
  return near && distance(near) > Math.hypot(view.w, view.h) * .64 ? null : near;
}

// A building on the real map opens its floor to the backdrop too: the map's buildings in front of that floor (taller
// along a canal) draw as ghosts so it shows.
// How far the cut must be open before the buildings in front of it turn to ghosts.
const GHOSTS_FROM = .5;
function focusOf(target: StreetBuilding, floor: number): BackdropFocus | null {
  const frame = target.frame;
  return frame ? { ring: (frame.rings[0] ?? []).map((p) => { const [x, , z] = toWorld(frame, fromOrigin(frame, p)); return [x, z] as const; }), floor } : null;
}

// One floor of the cutaway as the blend reads it: its layers and its numbered stairs.
type Cut = NonNullable<ReturnType<ReturnType<typeof cutawayBuilder>>>;
type CutLayer = Cut["layers"][number];
type ReadFloor = Omit<Cut, "stairs"> & { stairs: (LocalStairs & { index: number }) | null };

// The open floor of a building: the cutaway layers, the stairs and the share of the building it covers.
export type StreetOverlay = NonNullable<ReturnType<ReturnType<typeof cityFloorView>["drawFloor"]>> & { hidden?: ReadonlySet<string> };

export function cityFloorView(space: HTMLElement, state: StreetUi, street: CutawayOwners, draw: () => void, signal: AbortSignal,
  onChange?: (place: StreetBuilding, index: number) => void) {
  const cut = cutawayBuilder(street),
    outlines = cityWallContours(space);
  const labels = space.querySelector<HTMLElement>(".orbit-nodes");
  let place: StreetBuilding | null | undefined, lift: { anchor: number[]; y: number; from: number; height: number; levels?: readonly number[]; ceilings?: readonly number[] } | null | undefined;
  const pane = space.parentElement;
  if (!pane) throw new Error("The street view sits outside a world pane");
  const nav = floorNavigation(pane, {
    signal,
    draw,
    change(index) {
      if (!place) return;
      state.cityTarget = place.id;
      state.cityFloorPlace = place.id;
      state.cityFloor = index;
      lift = state.cityAnchor && {
        anchor: state.cityAnchor,
        y: state.cityAnchor[1] ?? 0,
        from: nav.position,
        height: place.shell.height / place.plan.floors.length,
        ...(place.frame?.customLevels && { levels: place.frame.levels, ...(place.frame.ceilings && { ceilings: place.frame.ceilings }) }),
      };
      onChange?.(place, index);
    },
  });
  function cameraFloor(p: StreetBuilding | null | undefined, fallback: number): number {
    const anchor = state.cityAnchor;
    if (lift && anchor && anchor === lift.anchor) {
      anchor[1] = lift.levels
        ? lift.y + levelHeightAt(lift.levels, nav.position, lift.ceilings) - levelHeightAt(lift.levels, lift.from, lift.ceilings)
        : lift.y + (nav.position - lift.from) * lift.height;
    }
    return p && place?.id === p.id ? nav.position : fallback;
  }
  function drawFloor(target: StreetBuilding | null | undefined, level: number, camera: SceneCamera, streetScale: number, forceOpen = false) {
    if (place !== target) lift = null;
    place = target;
    const baseAmount = cutawayAmount(target, camera, streetScale);
    const amount = forceOpen && target && target.kind !== "park" ? Math.max(baseAmount, 1) : baseAmount;
    // A building that is not opening has no floors to step through yet: its floors are planned once it opens.
    nav.sync(target?.id ?? "", level, amount ? target?.plan.floors.length || 0 : 0, amount > 0.72);
    if (!target || !amount) {
      outlines(camera, []);
      if (labels) labels.style.opacity = "1";
      return null;
    }
    const read = (i: number): ReadFloor => {
      const floor = cut(target, i, amount, state.yaw, state.cityPlan);
      if (!floor) throw new Error("No floor " + i + " in " + target.id);
      return { ...floor, stairs: numbered(floor.stairs) };
    };
    const blend = floorSection<CutLayer, ReadFloor>(nav.position, read),
      closest = read(Math.round(nav.position));
    outlines(camera, blend.walls);
    if (labels) labels.style.opacity = String(nav.labelOpacity);
    return { ...closest, layers: blend.layers, stairs: blend.stairs, focus: amount > GHOSTS_FROM ? focusOf(target, closest.inside.base) : null };
  }
  return { cameraFloor, drawFloor, landings: nav.landings, open: nav.open, forget: cut.forget };
}
