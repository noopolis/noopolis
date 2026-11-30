// The building's DOM labels: summit deck buttons, room names, the plenary caption and the seated
// agents. They are buttons over the canvas, placed each frame so none overlap, the most important first.
import type { Society } from "@noopolis/model";
import type { BuildingLayout, BuildingRoom } from "../../../shared/layout/building-layout.ts";
import type { Point, SceneCamera } from "../../../shared/layout/scene-camera.ts";
import { placeLabel } from "../../../shared/canvas2d/scene-labels.js";
import type { BuildingScene } from "./scene-types.ts";

// A placed label's box in canvas pixels.
export interface Occupied { x: number; y: number; w: number; h: number }
export type PlaceLabels = (camera: SceneCamera, away: ReadonlySet<string> | null) => Occupied[];
interface LabelUi { selected?: string | null | undefined }
interface Node {
  el: HTMLElement;
  at: Point;
  center?: Point | undefined;
  id?: string;
  floor?: boolean;
  person?: boolean;
  room?: string;
  full?: string;
  short?: string;
  roomData?: BuildingRoom;
}
interface LabelOptions { person?: boolean; room?: boolean; anchor?: number; landing?: boolean }

const place: (el: HTMLElement, point: { x: number; y: number }, view: SceneCamera, occupied: Occupied[], options: LabelOptions) => void =
  placeLabel;

function button(id: string, className: string, title: string): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.dataset.orbitId = id;
  el.className = className;
  el.setAttribute("aria-label", title);
  return el;
}

function shortName(room: BuildingRoom, full: string, used: Set<string>): string {
  const words = full.trim().split(/\s+/);
  let short = (room.shortLabel || (words.length > 1 ? words.map((word) => word[0]).join("") : full.slice(0, 3))).toUpperCase();
  if (used.has(short)) {
    const base = full.replace(/\s/g, "").toUpperCase();
    let size = 3;
    while (size < base.length && used.has(base.slice(0, size))) size++;
    short = base.slice(0, size);
  }
  used.add(short);
  return short;
}

export function buildingLabels(layer: HTMLElement, s: Society, u: LabelUi, b: BuildingLayout, scene: BuildingScene,
  focus: BuildingRoom | null | undefined): PlaceLabels {
  const nodes: Node[] = [], used = new Set<string>();
  for (const deck of "decks" in scene ? scene.decks : []) {
    const el = button(deck.key, "summit-floor", "Zoom to floor " + (deck.index + 1));
    el.textContent = "Floor " + (deck.index + 1);
    nodes.push({ el, at: deck.label, id: deck.key, floor: true });
  }
  const singleTeam = new Set(scene.labels.map((n) => n.room.groupId)).size === 1;
  for (const { room, at, center, color } of scene.labels) {
    const full = singleTeam && room.office ? room.office : room.title;
    const el = button(room.key, "building-room", "Open " + room.title);
    if (color) el.style.setProperty("--room-color", color);
    el.textContent = full;
    nodes.push({ el, at, center, id: room.key, full, short: shortName(room, full, used), roomData: room });
  }
  if (b.summit) {
    const el = document.createElement("span");
    el.className = "building-plenary";
    el.textContent = "Plenary";
    nodes.push({ el, at: scene.plenary || [0, 0.57 + (scene.labels[0]?.room.floor ?? 0) * b.story + 1.12, 0] });
  }
  for (const seat of scene.seats) {
    const p = seat.p, el = button(p.id, "city-resident" + (u.selected === p.id ? " chosen" : ""), "Inspect " + p.name);
    if (seat.station) {
      el.setAttribute("aria-description", seat.station);
      el.title = seat.station;
    }
    const name = document.createElement("b");
    name.textContent = p.name;
    el.append(name);
    nodes.push({ el, at: seat.at, id: p.id, room: seat.room, person: true });
  }
  layer.replaceChildren(...nodes.map((n) => n.el));
  return (cam, away) => {
    const accepted: Occupied[] = [];
    const smallRooms = !!("decks" in scene && scene.decks.length && cam.w < 600 && cam.scale * b.rw < 100);
    const priority = (n: Node): number => n.floor ? 6 : n.id === u.selected || (focus && n.room === focus.key) ? 4 : n.person ? 1
      : n.roomData?.depth === 1 ? 3 : 2;
    const items = nodes.map((n) => ({ n, p: cam.project(smallRooms && n.roomData?.delegation && n.center ? n.center : n.at), rank: priority(n) }));
    items.sort((a, c) => c.rank - a.rank ||
      Math.hypot(a.p.x - cam.w / 2, a.p.y - cam.h / 2) - Math.hypot(c.p.x - cam.w / 2, c.p.y - cam.h / 2));
    for (const { n, p } of items) {
      const { el, roomData: room } = n;
      el.hidden = true;
      if (room?.delegation && "decks" in scene && scene.decks.length) {
        const label = smallRooms ? n.short : n.full;
        if (label !== undefined && el.textContent !== label) el.textContent = label;
        el.classList.toggle("short-delegation", smallRooms);
        el.title = n.full ?? "";
      }
      if (b.summit && room && room.depth > 1 && room.path[0] !== focus?.path[0] && cam.scale * b.rw < 145 + (room.depth - 2) * 70) continue;
      if (p.x < 3 || p.x > cam.w - 3 || p.y < 3 || p.y > cam.h - 3) continue;
      // A live agent away from this desk is drawn where it is now.
      if (n.person && n.id && away?.has(n.id)) continue;
      if (n.person && !(n.room === focus?.key || n.id === u.selected || cam.scale > 25 || (s.people.length <= 5 && cam.scale > 15))) continue;
      place(el, p, cam, accepted, { person: !!n.person, room: !n.person && !!n.id, anchor: n.person ? 0.94 : 0.52 });
    }
    return accepted;
  };
}
