// The building pane's DOM controls: the room finder, the path back from a room, and the heading,
// summary and accessible name that say which floor or room is shown.
import type { Society } from "@noopolis/model";
import { count, drawIcons } from "@noopolis/ui";
import type { BuildingLayout, BuildingRoom } from "../../../shared/layout/index.ts";

export function floorName(floor: readonly BuildingRoom[], i: number): string {
  const names = [...new Set(floor.map((r) => r.name))];
  return "Floor " + (i + 1) + (names.length <= 2 ? " · " + names.join(" / ") : "");
}

const roomPath = (room: BuildingRoom): string => [...room.parents, room.title].join(" / ");

function icon(name: string): HTMLCanvasElement {
  const el = document.createElement("canvas");
  el.className = "icon";
  el.dataset.icon = name;
  el.setAttribute("aria-hidden", "true");
  return el;
}

// The "Find a room" select, one option group per floor, plus a phone Fit view button.
export function roomFinder(b: BuildingLayout, focus: BuildingRoom | null | undefined): { toolbar: HTMLElement; select: HTMLSelectElement; fitButton: HTMLButtonElement } {
  const toolbar = document.createElement("div");
  toolbar.className = "city-toolbar building-toolbar";
  const label = document.createElement("label"), select = document.createElement("select");
  label.className = "city-locator";
  select.setAttribute("aria-label", "Find a room");
  select.append(new Option("Find a room", ""));
  b.floors.forEach((floor, i) => {
    const group = document.createElement("optgroup");
    group.label = floorName(floor, i);
    for (const r of floor) group.append(new Option(roomPath(r), r.key, r === focus, r === focus));
    select.append(group);
  });
  label.append(icon("compass"), select);
  const fitButton = document.createElement("button");
  fitButton.type = "button";
  fitButton.className = "building-fit-btn world-hud-settings-btn";
  fitButton.dataset.buildingFit = "";
  fitButton.setAttribute("aria-label", "Fit view");
  fitButton.title = "Fit view";
  fitButton.append(icon("fit"));
  toolbar.append(label);
  drawIcons(toolbar);
  drawIcons(fitButton);
  return { toolbar, select, fitButton };
}

// The path from the project to the focused room, or nothing at the building level.
export function showRoom(crumb: HTMLElement, select: HTMLSelectElement, s: Society, focus: BuildingRoom | null | undefined): void {
  select.value = focus?.key || "";
  crumb.hidden = !focus;
  if (!focus) return;
  const back = document.createElement("button"), here = document.createElement("span");
  back.type = "button";
  back.dataset.buildingBack = "";
  back.textContent = s.name;
  here.setAttribute("aria-current", "page");
  here.textContent = roomPath(focus);
  crumb.replaceChildren(back, icon("right"), here);
  drawIcons(crumb);
}

export interface Description { overview: boolean; level: number; focus: BuildingRoom | null | undefined }

export function describe(target: { pane: HTMLElement; space: HTMLElement; heading: Element; summary: Element | null },
  s: Society, b: BuildingLayout, { overview, level, focus }: Description): void {
  const { pane, space, heading, summary } = target;
  pane.dataset.floor = overview ? "all" : String(level + 1);
  space.setAttribute("aria-label", s.name + (b.summit ? " summit hall" : b.mind ? " robot mind" : " building") + ", " +
    (overview ? count(b.floors.length, "open floor") : floorName(b.floors[level] ?? [], level)));
  heading.textContent = focus?.title || s.name;
  if (!summary) return;
  summary.textContent = focus
    ? count(focus.people.length, focus.delegation ? "representative" : "agent", focus.delegation ? "representatives" : "agents") +
      " · Floor " + (level + 1)
    : [
      count(b.floors.length, "floor"),
      count(b.rooms.length, b.rooms.every((r) => r.delegation) ? "delegation room" : "room"),
      count(s.people.length, "agent"),
    ].join(" · ");
}
