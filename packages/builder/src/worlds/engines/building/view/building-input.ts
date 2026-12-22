// Pointer, keyboard and drag-and-drop input on the building pane: clicks open rooms and people, the
// breadcrumb goes back, the room finder jumps, Escape refits the summit and drops land in the room
// under the pointer.
import type { Society } from "@noopolis/model";
import type { WorldActions } from "../../../core/index.ts";
import type { BuildingLayout, BuildingRoom } from "../../../shared/layout/index.ts";

export interface BuildingInput {
  // The room, person or stair id under a pointer event, if any.
  hit(event: MouseEvent): string | null;
  open(id: string | null): void;
  up(): boolean;
  fit(): void;
  focus(): BuildingRoom | null | undefined;
}

const call = (action: unknown, ...args: unknown[]): unknown => (typeof action === "function" ? action(...args) : undefined);
const closest = (target: EventTarget | null, selector: string): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(selector) : null;

export function bindBuildingInput(pane: HTMLElement, space: HTMLElement, select: HTMLSelectElement, s: Society, b: BuildingLayout,
  actions: WorldActions, input: BuildingInput, signal: AbortSignal): void {
  const roomByKey = new Map(b.rooms.map((r) => [r.key, r]));
  const roomFor = (id: string | null): BuildingRoom | undefined =>
    b.rooms.find((r) => r.groupId === id || r.people.some((p) => p.id === id));
  if (b.summit)
    space.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      input.fit();
    }, { signal });
  select.addEventListener("change", () => {
    if (select.value) input.open(select.value);
    else input.fit();
  }, { signal });
  pane.addEventListener("click", (e) => {
    if (closest(e.target, "[data-building-fit]")) input.fit();
    else if (closest(e.target, "[data-building-back]")) input.up();
    else if (!e.defaultPrevented && e.target instanceof Node && space.contains(e.target) && !closest(e.target, "button")) input.open(input.hit(e));
  }, { signal });
  space.addEventListener("dragover", (e) => {
    if (actions.drop && e.dataTransfer?.types.includes("application/x-noopolis")) e.preventDefault();
  }, { signal });
  space.addEventListener("drop", (e) => {
    const payload = e.dataTransfer?.getData("application/x-noopolis");
    if (!actions.drop || !payload) return;
    e.preventDefault();
    const id = input.hit(e), room = (id && roomByKey.get(id)) || roomFor(id);
    const group = room?.groupId || input.focus()?.groupId || b.root.id;
    const target = id && s.people.some((p) => p.id === id) ? id : group;
    if (payload.startsWith("preset:")) call(actions.dropPreset, payload.slice(7), group === s.id ? null : group);
    else if (payload.startsWith("asset:")) call(actions.dropAsset, payload.slice(6), target);
    else if (payload.startsWith("skin:")) call(actions.dropSkin, payload.slice(5), group);
    else call(actions.drop, payload, target);
  }, { signal });
}
