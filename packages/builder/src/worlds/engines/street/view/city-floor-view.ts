import { CITY_UNIT } from "@noopolis/model";
import { chosenLook } from "../../../core/index.ts";
import { cutawayAmount, forgetClosed, zoomDetail, type cutawayBuilder } from "../../../shared/three/index.ts";
import { floorNavigation, cityWallContours, iconNode } from "../../../shared/view/index.ts";
import {
  floorSection, screenToPlane, type SceneCamera, inFootprint, fromOrigin, toPlan, toWorld, levelHeightAt,
} from "../../../shared/layout/index.ts";
import type { LocalStairs } from "../../../shared/layout/index.ts";
import type { BackdropFocus, Span } from "../../../shared/three/index.ts";
import { floorLining } from "../three/city-floor-lining.ts";
import { shotWorld } from "../layout/street-shot-world.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { colosseumOpened } from "./colosseum.ts";
import type { StreetBuilding, StreetScene } from "../layout/street-scene.ts";
import type { StreetUi } from "./street-view-types.ts";

export function edgeFloorPicker(camera: SceneCamera, building: StreetBuilding, floor: number, followedId?: string): boolean {
  const eye = camera.perspective?.eye;
  if (!eye) return false;
  // A balcony belongs to the home even when the camera crosses the facade.
  if (building.kind === "house" && followedId === building.id) return true;
  return shotWorld(undefined, { building, floor }).open(eye[0]!, eye[1]!, eye[2]!);
}

// The mesh builder numbers a floor's stairs, though the walking layout does not name the index.
const hasIndex = (stairs: LocalStairs): stairs is LocalStairs & { index: number } => "index" in stairs && typeof stairs.index === "number";
const numbered = (stairs: LocalStairs | undefined): (LocalStairs & { index: number }) | null => stairs && hasIndex(stairs) ? stairs : null;

// The building whose interior is open: only an explicitly opened building (`pointed` or `target`),
// or the previous one while the camera is flying back out so its roof closes smoothly.
export function cutawayTarget(
  { pointed, target, previous }: Record<"pointed" | "target" | "previous", StreetBuilding | undefined>,
  flying: boolean,
): StreetBuilding | null | undefined {
  const open = pointed || target;
  if (open) return open;
  return flying ? previous : null;
}

// Whether a canvas click lands inside an open cutaway building's horizontal footprint on its open floor.
export function insideCutaway(
  building: StreetBuilding | undefined,
  floorBase: number,
  camera: SceneCamera,
  x: number,
  y: number,
): boolean {
  if (!building) return false;
  const world = screenToPlane(camera, x, y, floorBase);
  if (building.frame) {
    const [px = 0, , pz = 0] = toPlan(building.frame, world);
    return inFootprint([px - building.frame.x, pz - building.frame.z], building.frame.rings);
  }
  return Math.abs((world[0] ?? 0) - building.x) <= building.shell.width / 2
    && Math.abs((world[2] ?? 0) - building.z) <= building.shell.depth / 2;
}

// A building on the real map opens its floor to the backdrop too: the map's buildings in front of that floor (taller
// along a canal) draw as ghosts so it shows.
// How far the cut must be open before the buildings in front of it turn to ghosts.
const GHOSTS_FROM = .5;
function rectRing(cx: number, cz: number, yaw: number, halfU: number, halfV: number): readonly (readonly [number, number])[] {
  const ux = Math.cos(yaw), uz = Math.sin(yaw), vx = -uz, vz = ux;
  return [
    [cx - ux * halfU - vx * halfV, cz - uz * halfU - vz * halfV],
    [cx + ux * halfU - vx * halfV, cz + uz * halfU - vz * halfV],
    [cx + ux * halfU + vx * halfV, cz + uz * halfU + vz * halfV],
    [cx - ux * halfU + vx * halfV, cz - uz * halfU + vz * halfV],
  ];
}

function focusOf(target: StreetBuilding, floor: number, agent?: readonly [number, number, number]): BackdropFocus | null {
  const frame = target.frame;
  if (!frame && !agent) return null;
  const ring = frame
    ? (frame.rings[0] ?? []).map((p) => { const [x, , z] = toWorld(frame, fromOrigin(frame, p)); return [x, z] as const; })
    : [
      [target.x - target.shell.width / 2, target.z - target.shell.depth / 2] as const,
      [target.x + target.shell.width / 2, target.z - target.shell.depth / 2] as const,
      [target.x + target.shell.width / 2, target.z + target.shell.depth / 2] as const,
      [target.x - target.shell.width / 2, target.z + target.shell.depth / 2] as const,
    ];
  const under = frame?.underground;
  if (!under) return { ring, floor, ...(agent ? { agent } : {}) };
  // For underground cutaways, ghost only buildings genuinely occluding the active visible platforms and concourse
  // rather than everything overlapping empty corners of the outer excavation rectangle.
  const activeDepthMetres = Math.max(0, (under.surfaceY - floor) * CITY_UNIT);
  const regions: { ring: readonly (readonly [number, number])[]; floor: number }[] = [];
  for (const p of under.platforms) {
    if (p.depthMetres > activeDepthMetres + 0.8) continue;
    regions.push({ ring: rectRing(p.center[0], p.center[1], p.yaw, p.length * 0.48, p.width * 0.5), floor: p.surfaceY });
  }
  if (under.mezzanineBox) {
    const mb = under.mezzanineBox;
    regions.push({ ring: rectRing(mb.center[0], mb.center[1], mb.yaw, mb.spanU * 0.48, mb.spanV * 0.48), floor: under.mezzanineY });
  }
  return { ring, floor, ...(regions.length ? { regions } : {}), ...(agent ? { agent } : {}) };
}

// One floor of the cutaway as the blend reads it: its layers and its numbered stairs.
type Cut = NonNullable<ReturnType<ReturnType<typeof cutawayBuilder>>>;
type CutLayer = Cut["layers"][number];
type ReadFloor = Omit<Cut, "stairs"> & { stairs: (LocalStairs & { index: number }) | null };

// The open floor of a building: the cutaway layers, the stairs and the share of the building it covers.
export type StreetOverlay = NonNullable<ReturnType<ReturnType<typeof cityFloorView>["drawFloor"]>> & {
  hidden?: ReadonlySet<string>;
  ghostSpans?: readonly Span[];
  ghostIds?: ReadonlySet<string>;
};

export function cityFloorView(space: HTMLElement, state: StreetUi, cut: ReturnType<typeof cutawayBuilder>, city: StreetScene, draw: () => void, signal: AbortSignal,
  onChange?: (place: StreetBuilding, index: number) => void, onClose?: () => void,
  fixed: (place: StreetBuilding | null | undefined) => boolean = () => false,
  prepareFloor?: (mesh: CutLayer["mesh"]) => boolean) {
  const closing = forgetClosed(cut.forget);
  const canvas = space.querySelector("canvas");
  const outlines = cityWallContours(space);
  const labels = space.querySelector<HTMLElement>(".orbit-nodes");
  // A big floor builds a slice a frame (cutawayBuilder's ready): the cut drawn last stays until it is in.
  let last: ReturnType<typeof opened> | null = null, again = 0, waiting = false, drawnAt = 0;
  const drawAgain = (): void => {
    if (again) return;
    again = requestAnimationFrame((time) => {
      again = 0;
      if (!waiting || signal.aborted) return;
      if (drawnAt >= time) drawAgain(); else draw();
    });
  };
  signal.addEventListener("abort", () => { cancelAnimationFrame(again); closing(null, true); }, { once: true });
  let place: StreetBuilding | null | undefined, lift: { anchor: number[]; y: number; from: number; height: number; levels?: readonly number[]; ceilings?: readonly number[] } | null | undefined;
  const pane = space.parentElement;
  if (!pane) throw new Error("The street view sits outside a world pane");
  const nav = floorNavigation(pane, {
    signal,
    draw,
    change(index) {
      if (!place || fixed(place)) return;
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
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "street-interior-close";
  closeButton.dataset["closeInterior"] = "";
  closeButton.title = "Close interior (Escape)";
  closeButton.hidden = true;
  const closeLabel = document.createElement("span");
  closeLabel.textContent = "Close interior";
  closeButton.append(iconNode("x"), closeLabel);
  // An opened building of the city's map that no place stands in yet takes a new group: the app's add form opens with
  // this building chosen (data-action new-team, its target the building's id).
  const placeButton = document.createElement("button");
  placeButton.type = "button";
  placeButton.className = "street-interior-close street-interior-place";
  placeButton.dataset["action"] = "new-team";
  placeButton.hidden = true;
  const placeLabel = document.createElement("span");
  placeLabel.textContent = "Move a group in here";
  placeButton.append(iconNode("plus"), placeLabel);
  if (onClose) {
    (pane.querySelector(".world-hud-footer") || pane.querySelector(".world-hud") || pane).append(placeButton, closeButton);
    signal.addEventListener("abort", () => placeButton.remove(), { once: true });
    closeButton.addEventListener("click", () => onClose(), { signal });
    signal.addEventListener("abort", () => closeButton.remove(), { once: true });
  }
  function cameraFloor(p: StreetBuilding | null | undefined, fallback: number): number {
    const anchor = state.cityAnchor;
    if (lift && anchor && anchor === lift.anchor) {
      anchor[1] = lift.levels
        ? lift.y + levelHeightAt(lift.levels, nav.position, lift.ceilings) - levelHeightAt(lift.levels, lift.from, lift.ceilings)
        : lift.y + (nav.position - lift.from) * lift.height;
    }
    return p && place?.id === p.id ? nav.position : fallback;
  }
  function drawFloor(
    target: StreetBuilding | null | undefined,
    level: number,
    camera: SceneCamera,
    streetScale: number,
    forceOpen = false,
    agent?: readonly [number, number, number],
  ) {
    if (place !== target) lift = null;
    place = target;
    const baseAmount = cutawayAmount(target, camera, streetScale);
    const amount = forceOpen && target && target.kind !== "park" ? Math.max(baseAmount, 1) : baseAmount;
    const visible = amount > 0.72;
    // A building that is not opening has no floors to step through yet: its floors are planned once it opens.
    // A floor the world is locked on shows no way off it: no stepper, stairs or closing.
    const held = fixed(target);
    nav.sync(target?.id ?? "", level, amount ? target?.plan.floors.length || 0 : 0, visible && !held, false, target?.frame?.levelNames);
    const showClose = !!onClose && !!target && visible && !held;
    if (closeButton.hidden === showClose) closeButton.hidden = !showClose;
    const free = showClose && /^map\/\d+$/.test(target.id);
    if (placeButton.hidden === free) placeButton.hidden = !free;
    if (free && placeButton.dataset["target"] !== target.id) placeButton.dataset["target"] = target.id;
    drawnAt = performance.now();
    const low = Math.floor(nav.position), count = target?.plan.floors.length ?? 0;
    // Follow can orbit away from the controls to clear a street. Cut the walls facing the drawn camera.
    const yaw = agent && !camera.perspective ? Math.atan2(camera.front[0], camera.front[2]) : state.yaw;
    waiting = !!target && !!amount && !cut.ready(target, [low, Math.round(nav.position), ...(nav.position > low ? [low + 1] : [])]
      .filter((i) => i >= 0 && i < count), yaw, state.cityPlan, camera.scale, prepareFloor);
    if (waiting) drawAgain();
    const away = !target && !amount && !chosenLook() && (canvas ? zoomDetail(canvas, camera) === 0 : !camera.perspective && camera.scale < 2);
    closing(target && amount ? target.id : null, away);
    if (!target || !amount || (waiting && last?.id !== target.id)) {
      outlines(camera, []);
      if (labels) labels.style.opacity = "1";
      return last = null;
    }
    if (!waiting || !last) last = colosseumOpened(city.mapCity ? cityMapFor(city.mapCity, city.mapArea) : undefined, opened(target, amount, agent, yaw), camera, draw);
    const inside = camera.perspective?.walkingTo && camera.perspective.eye[1]! <= last.inside.ceiling;
    outlines(camera, inside ? [] : last.walls);
    // Keep the front walls and roof around an eye inside the cutaway. Leave the floor mesh and its hidden seats intact.
    if (inside) {
      const layers = last.layers.map(part => part.floor === undefined ? { ...part, alpha: 1 } : part);
      const lining = city.mapCity && floorLining(last.inside, cityMapFor(city.mapCity, city.mapArea));
      if (lining) layers.push({ mesh: lining, alpha: 1, indoor: true });
      return { ...last, layers };
    }
    if (labels) labels.style.opacity = String(nav.labelOpacity);
    return last;
  }
  // The open building's floors at the navigation's position, blended between two while it moves.
  function opened(target: StreetBuilding, amount: number, agent: readonly [number, number, number] | undefined, yaw: number) {
    const read = (i: number): ReadFloor => {
      const floor = cut(target, i, amount, yaw, state.cityPlan);
      if (!floor) throw new Error("No floor " + i + " in " + target.id);
      return { ...floor, stairs: numbered(floor.stairs) };
    };
    const blend = floorSection<CutLayer, ReadFloor>(nav.position, read),
      closest = read(Math.round(nav.position));
    const focusFloor = closest.inside.base;
    return {
      ...closest,
      walls: blend.walls,
      layers: blend.layers,
      stairs: blend.stairs,
      ...(target.frame?.underground && { underground: target.frame.underground }),
      focus: amount > GHOSTS_FROM ? focusOf(target, focusFloor, agent) : null,
    };
  }
  return {
    cameraFloor, drawFloor,
    edgePicker(camera: SceneCamera, followedId?: string) {
      return !!(place && last && edgeFloorPicker(camera, place, last.inside.index, followedId));
    },
    landings: (...args: Parameters<typeof nav.landings>) => nav.landings(args[0], fixed(place) ? [] : args[1], args[2], args[3]),
    open: (id: unknown) => !fixed(place) && nav.open(id),
  };
}
