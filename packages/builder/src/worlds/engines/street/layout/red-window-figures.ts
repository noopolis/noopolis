// The person in each open red-light window (city-map-window-rooms.ts): an adult woman in opaque lingerie (a bra and
// briefs, sometimes stockings or a robe over them), calm in her small room after dusk: standing, looking at her phone,
// sitting on the stool or setting the curtain straight. A room with its curtain drawn shows no one. Nothing names a city.
import type { ClothesColorId } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import { windowRooms, type WindowPose, type WindowRoom } from "./city-map-window-rooms.ts";
import type { DressedFigure } from "../../../core/index.ts";
import type { Point3 } from "../../../shared/layout/index.ts";

export interface WindowFigure { id: string; at: Point3; heading: number; room: WindowRoom }

export interface NightPose { id: string; at: number[]; heading: number; mode: string; posture: string; moving: boolean; offstage: boolean; scale?: number; [detail: string]: unknown }

// The figures' size, as every window figure (frontage-spots.ts), and how far behind the glass they stand.
const SCALE = 0.62, INSET = 0.36, STOOL_INSET = 0.5;
const SETS: readonly ClothesColorId[] = ["black", "red", "burgundy", "white", "navy", "purple"];
const SHOES: readonly ClothesColorId[] = ["black", "red"];
const REST: Partial<Record<WindowPose, { kind: "stand"; act: string }>> = {
  phone: { kind: "stand", act: "scroll" }, curtain: { kind: "stand", act: "curtain" },
};

function unit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}
const pick = <T>(list: readonly T[], id: string, salt: string): T => list[Math.floor(unit(id + salt) * list.length)]!;

/** The body and clothes of a window's figure, seeded by its id: an adult woman of 23 to 45 in a matching set. */
export function windowDress(id: string): DressedFigure {
  const set = pick(SETS, id, ":set"), shoes = pick(SHOES, id, ":shoes"), years = 23 + Math.floor(unit(id + ":years") * 23);
  const stockings = unit(id + ":stockings") < 0.45, robe = unit(id + ":robe") < 0.2;
  return {
    profile: { presents: "woman", years, picks: { top: set, bottom: set, shoes, topCut: "fitted" }, key: "window;" + id },
    clothes: { top: "bra", legs: "briefs", ...(stockings && { feet: "stockings" }), ...(robe && { outerwear: "robe" }) },
  };
}

const cache = new WeakMap<CityMap, WindowFigure[]>();

/** The place of the figure in every open window room on the map, cached on the map. */
export function redWindowFigures(map: CityMap): WindowFigure[] {
  const hit = cache.get(map);
  if (hit) return hit;
  const figures = windowRooms(map).filter((room) => !room.drawn).map((room): WindowFigure => {
    const inset = room.pose === "stool" ? STOOL_INSET : INSET;
    return { id: room.id, at: [room.x - room.nx * inset, room.sill, room.z - room.nz * inset], heading: Math.atan2(room.nz, room.nx), room };
  });
  cache.set(map, figures);
  return figures;
}

/** Crowd figures for the open windows that named staff did not take, from 19:00 to 03:00. */
export function crowdWindowPoses(figures: readonly WindowFigure[], claimed: ReadonlySet<string>, minute: number | undefined): NightPose[] {
  if (minute === undefined) return [];
  const now = ((minute % 1440) + 1440) % 1440;
  if (now < 19 * 60 && now >= 3 * 60) return [];
  return figures.filter((figure) => !claimed.has(figure.id)).map(({ id, at, heading, room }) => {
    const rest = REST[room.pose];
    return { id, at: [...at], heading, mode: "walk", posture: room.pose === "stool" ? "seated" : "standing", moving: false, offstage: false,
      scale: SCALE, roomLight: 1, dressed: windowDress(id), ...(rest && { rest }) };
  });
}
