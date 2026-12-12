// The person in each open red-light window (city-map-window-rooms.ts): an adult woman in opaque lingerie (a bra and
// briefs, sometimes stockings), in her small room after dusk: in the doorway, leaning on the frame, on the stool with her
// phone, at the mirror, tapping the glass or talking through the half-open door. A room with its curtain drawn shows no one. Nothing names a city.
import { SKIN_TONES, type HairColorId, type HairStyleId, type SkinToneId } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import { windowRooms, type WindowPose, type WindowRoom } from "./city-map-window-rooms.ts";
import { liveNoise, type DressedFigure, type WindowOutfit } from "../../../core/index.ts";
import type { Point3 } from "../../../shared/layout/index.ts";

export interface WindowFigure { id: string; at: Point3; heading: number; room: WindowRoom }

export interface NightPose { id: string; at: number[]; heading: number; mode: string; posture: string; moving: boolean; offstage: boolean; scale?: number; [detail: string]: unknown }

// The figures' size, as every window figure (frontage-spots.ts), and how far behind the glass they stand.
export const WINDOW_FIGURE_SCALE = 0.66;
const SCALE = WINDOW_FIGURE_SCALE, INSET = 0.36, STOOL_INSET = 0.5;
// Which way along the wall (+a) is her body's right (+Z), when she faces the street.
const LEAN_SIDE = 1;
// Lit by the room's own lamp and inside (traffic-models.ts): the window's soft light, not the street's.
const LIT_INSIDE = 5;
// Sets in the shares press photographs of the windows show (reference/NOTES.md): black about a third, white or pastel
// about a third, neon a fifth, the rest orange. White and neon glow under the black light. Each is the set's colour, its
// trim, whether it glows, and its weight. Never red: it would vanish into the red room.
const SETS: readonly (readonly [set: string, trim: string, glow: boolean, weight: number])[] = [
  ["#17151a", "#2c2730", false, 9], ["#17151a", "#f2f1ee", false, 3], ["#f2f1ee", "#ffffff", true, 6], ["#f2b6c8", "#f8d6e0", false, 1],
  ["#c9b6ee", "#e2d8f6", true, 1], ["#a9cdef", "#d4e6f7", false, 1], ["#ff4fae", "#ff86c8", true, 2], ["#a6ff4a", "#d2ff8a", true, 2],
  ["#f1ff4a", "#fbffa0", true, 1], ["#4ae2ff", "#9df0ff", true, 1], ["#ff8a3a", "#ffb27a", true, 3],
];
const SHOES: readonly (readonly [string, number])[] = [["#141215", 5], ["#f2f1ee", 3], ["#e8e1dc", 2], ["#ff4fae", 1]];
const LIPS: readonly string[] = ["#a8283a", "#c2506a", "#8c3040", "#b9665e", "#d0486e"];
const HAIR: readonly (readonly [HairStyleId, number])[] = [["long", 8], ["curly", 2], ["ponytail", 1], ["braids", 1], ["afro", 1]];
const HAIR_TONES: readonly (readonly [HairColorId, number])[] = [["black", 3], ["dark brown", 3], ["brown", 2], ["light brown", 1],
  ["blonde", 2], ["light blonde", 2], ["auburn", 1], ["red", 1]];
const SKINS = Object.keys(SKIN_TONES) as SkinToneId[];
const REST: Record<WindowPose, { kind: "stand" | "chair"; act: string }> = {
  doorway: { kind: "stand", act: "doorway" }, lean: { kind: "stand", act: "lean" }, phone: { kind: "stand", act: "scroll" },
  stool: { kind: "chair", act: "scroll" }, mirror: { kind: "stand", act: "mirror" }, knock: { kind: "stand", act: "knock" },
  chat: { kind: "stand", act: "chat" }, curtain: { kind: "stand", act: "curtain" },
};

function unit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}
const pick = <T>(list: readonly T[], id: string, salt: string): T => list[Math.floor(unit(id + salt) * list.length)]!;
// A row of a table, as likely as its weight (its last number).
function weighted<R extends readonly unknown[]>(list: readonly R[], id: string, salt: string): R {
  const weight = (row: R): number => row[row.length - 1] as number;
  let roll = unit(id + salt) * list.reduce((sum, row) => sum + weight(row), 0);
  for (const row of list) if ((roll -= weight(row)) < 0) return row;
  return list[0]!;
}

/** The body and clothes of a window's figure, seeded by its id: an adult woman of 21 to 45 of any skin tone, her hair long
 * and styled, made up, in a matching set and high heels, sometimes stockings. */
export function windowDress(id: string): DressedFigure {
  const [set, trim, glow] = weighted(SETS, id, ":set");
  const years = 21 + Math.floor(unit(id + ":years") * 25), stockings = unit(id + ":stockings") < 0.3;
  const outfit: WindowOutfit = { set, trim, glow, shoes: weighted(SHOES, id, ":shoes")[0], lips: pick(LIPS, id, ":lips"),
    full: unit(id + ":full") < 0.35, ...(stockings && { stockings: glow && set === "#f2f1ee" ? "#e9e7e4" : "#231d21" }) };
  const picks = { hair: weighted(HAIR, id, ":hair")[0], hairColor: weighted(HAIR_TONES, id, ":tone")[0],
    skin: pick(SKINS, id, ":skin"), topCut: "fitted" as const };
  return {
    profile: { presents: "woman", years, picks, key: "window;" + id },
    clothes: { top: "bra", legs: "briefs", ...(stockings && { feet: "stockings" }) },
    outfit,
  };
}

// Where she stands in her room for each pose: how far behind the glass, how far along the wall (+a), and how far she
// turns from the street toward +a. Leaning, she stands by the frame on the side her lean takes (body-acting.ts).
function standing(room: WindowRoom): { depth: number; side: number; turn: number } {
  const lean = liveNoise(room.id, "body-acting-side") < 0.5 ? -1 : 1;
  switch (room.pose) {
    case "stool": return { depth: STOOL_INSET, side: 0, turn: 0 };
    // By the jamb her hand rests on.
    case "doorway": return { depth: 0.22, side: LEAN_SIDE * lean * (room.half - 0.24), turn: 0 };
    case "lean": return { depth: 0.28, side: LEAN_SIDE * lean * (room.half - 0.3), turn: 0 };
    case "knock": return { depth: 0.17, side: 0, turn: 0 };
    case "mirror": return { depth: 0.3, side: 0, turn: 0 };
    // By the door left ajar on the +a side, turned to it.
    case "chat": return { depth: 0.2, side: room.half - 0.32, turn: 0.4 };
    default: return { depth: INSET, side: 0, turn: 0 };
  }
}

const cache = new WeakMap<CityMap, WindowFigure[]>();

/** The place of the figure in every open window room on the map, cached on the map. */
export function redWindowFigures(map: CityMap): WindowFigure[] {
  const hit = cache.get(map);
  if (hit) return hit;
  const figures = windowRooms(map).filter((room) => !room.drawn).map((room): WindowFigure => {
    const { depth, side, turn } = standing(room), { x, z, nx, nz, ax, az } = room;
    // Facing the street, turned `turn` toward the wall's +a side (to the mirror, or to the door left ajar).
    const fx = nx * Math.cos(turn) + ax * Math.sin(turn), fz = nz * Math.cos(turn) + az * Math.sin(turn);
    return { id: room.id, at: [x - nx * depth + ax * side, room.sill, z - nz * depth + az * side], heading: Math.atan2(fz, fx), room };
  });
  cache.set(map, figures);
  return figures;
}

/** Crowd figures for the open windows that named staff did not take, from 19:00 to 03:00. */
export function crowdWindowPoses(figures: readonly WindowFigure[], claimed: ReadonlySet<string>, minute: number | undefined): NightPose[] {
  if (minute === undefined) return [];
  const now = ((minute % 1440) + 1440) % 1440;
  if (now < 19 * 60 && now >= 3 * 60) return [];
  return figures.filter((figure) => !claimed.has(figure.id)).map(windowFigurePose);
}

/** Staff posted at a map window (frontage-spots.ts) wear, act and are lit as its figure would be. */
export function staffAtWindows<P extends { id: string; [detail: string]: unknown }>(poses: P[], figures: readonly WindowFigure[]): P[] {
  return poses.map((pose) => {
    const figure = typeof pose["window"] === "string" ? figures.find((f) => f.id === pose["window"]) : undefined;
    return figure ? { ...pose, ...windowFigurePose(figure), id: pose.id } : pose;
  });
}

/** The pose of the woman in a window, dressed, posed and lit as that window's: the crowd's, or named staff posted there. */
export function windowFigurePose({ id, at, heading, room }: WindowFigure): NightPose {
  const rest = REST[room.pose];
  return { id, at: [...at], heading, mode: "walk", posture: room.pose === "stool" ? "seated" : "standing", moving: false, offstage: false,
    scale: SCALE, dressed: windowDress(id), roomLight: LIT_INSIDE, ...(rest && { rest }) };
}
