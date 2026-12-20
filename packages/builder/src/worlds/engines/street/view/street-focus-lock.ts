import type { Society } from "@noopolis/model";
import { iconNode } from "../../../shared/view/index.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";
import type { FrameTarget, StreetUi } from "./street-view-types.ts";

// The place a society's world opens on (`worldFocus`), and the lock that keeps the view on that place and floor.
export interface StreetFocusLock {
  // The focused place and the floor it opens on, when the society names one this world draws.
  readonly place: string | undefined;
  readonly floor: number;
  // True while the view is held there: no other place, floor or the city until the viewer unlocks it.
  readonly locked: boolean;
  // Whether the lock keeps this building's floor fixed (no stepper, no stairs, no closing it).
  fixes(building: StreetBuilding | null | undefined): boolean;
  // Whether going to `id` would leave the locked place.
  refuses(id: string): boolean;
  // Lets the view go without moving it (following someone out of the place), so the button offers to lock again.
  release(): void;
  sync(): void;
  /** On each paint until done: frames the focus's people close once the world first shows them (`worldFocus.people`). */
  opening(pose: (id: string) => { at?: readonly number[] | undefined } | undefined, frame: (mark: FrameTarget) => void): void;
}

export function streetFocus(project: Society, ui: StreetUi, buildings: ReadonlyMap<string, StreetBuilding>) {
  const focus = project.worldFocus, building = focus ? buildings.get(focus.place) : undefined;
  const place = building?.id;
  const floor = building ? Math.min(focus?.floor ?? building.frame?.guestFloor ?? 0, Math.max(0, building.plan.floors.length - 1)) : 0;
  const lockable = !!place && !!focus?.lock, opens = !!place && (lockable && !ui.cityUnlocked || !ui.cityFocused);
  return { focus, building, place, floor, lockable, opens };
}

/** Points the view at the society's focus once, or every time while it is locked, and shows the way to unlock it
 *  (`release`: back out to the city) and lock it again (`reframe`) in the world panel's footer. */
export function streetFocusLock(pane: HTMLElement, project: Society, ui: StreetUi, buildings: ReadonlyMap<string, StreetBuilding>,
  reframe: (place: string, floor: number) => void, release: () => void, signal: AbortSignal): StreetFocusLock {
  const { focus, building, place, floor, lockable, opens } = streetFocus(project, ui, buildings);
  const atQueue = !focus?.people?.length && Object.values(project.dynamics?.queues ?? {}).some(q => q.at === place);
  const people = atQueue && place ? project.people.filter(p => p.stationary && p.teamIds.includes(place)).map(p => p.id) : focus?.people;
  let close = opens && people?.length ? people : undefined;
  const lock: StreetFocusLock = {
    place,
    floor,
    get locked() { return lockable && !ui.cityUnlocked; },
    fixes: (b) => lock.locked && !!b && b.id === place,
    refuses: (id) => lock.locked && id !== place,
    release: () => { if (lock.locked) { ui.cityUnlocked = true; sync(); } },
    sync,
    opening(pose, frame) {
      if (!close) return;
      const spots = close.map((id) => pose(id)?.at).filter((at): at is readonly number[] => !!at && at.length >= 3);
      if (spots.length < close.length) return;
      close = undefined;
      pane.dataset["opening"] = "framed"; // the opening shot is taken (tests wait on it)
      const mid = [0, 1, 2].map((k) => spots.reduce((sum, at) => sum + (at[k] ?? 0), 0) / spots.length) as [number, number, number];
      const reach = Math.max(...spots.map((at) => Math.hypot((at[0] ?? 0) - mid[0], (at[2] ?? 0) - mid[2])));
      frame({ at: mid, anchor: [mid[0], mid[1] + .55, mid[2]], span: Math.max(atQueue ? 9 : 2.4, reach * 1.6 + 1.6) });
    },
  };
  if (opens) {
    Object.assign(ui, { focus: place, selected: place, cityFloorPlace: place, cityFloor: floor, cityFocused: true, cityAnchor: null });
  }
  if (!lockable || !building) return lock;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "street-interior-close street-focus-lock";
  (pane.querySelector(".world-hud-footer") || pane.querySelector(".world-hud") || pane).append(button);
  signal.addEventListener("abort", () => button.remove(), { once: true });
  button.addEventListener("click", () => {
    ui.cityUnlocked = !ui.cityUnlocked;
    sync();
    if (ui.cityUnlocked) release();
    else reframe(building.id, floor);
  }, { signal });
  function sync(): void {
    const label = lock.locked ? "Show the city" : "Lock on " + building!.name;
    if (button.dataset["locked"] === String(lock.locked)) return;
    button.dataset["locked"] = String(lock.locked);
    button.title = lock.locked ? "This world is locked on " + building!.name + ". Unlock it to explore the city." : "Hold the view on " + building!.name + " again";
    button.setAttribute("aria-label", label);
    const text = document.createElement("span");
    text.textContent = label;
    button.replaceChildren(iconNode(lock.locked ? "map" : "target"), text);
  }
  sync();
  return lock;
}
