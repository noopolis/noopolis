// Which pictures a surveyed road sign shows, from its numbers in the German traffic code.
import { SIGN_STEP, SURVEY_SIGNS, type SurveySign } from "../src/worlds/engines/street/layout/city-map-survey.ts";

const [LEFT, RIGHT, BOTH] = [1, 2, 3];
// Whole numbers first, with their variant after the dash, then the number alone.
const SIGNS: Record<string, SurveySign> = {
  101: "danger", "101-11": "walkers", 102: "danger", 114: "danger", 112: "danger", 121: "danger", 123: "roadworks", 125: "two-way", 131: "signals", 133: "walkers", 136: "children",
  138: "bicycles-cross", 205: "yield", 206: "stop", 208: "yield", 209: "right", "209-10": "turn-left", "209-20": "turn-right", "209-30": "straight", 211: "right", "211-10": "left",
  214: "straight-right", "214-10": "straight-left", "214-30": "straight", 215: "roundabout", "220-10": "one-way-left", 220: "one-way-right", 222: "pass-right", "222-10": "pass-left",
  e224: "tram", 224: "tram", 229: "taxi", 237: "bicycle", 239: "foot", 240: "foot-and-bicycle", 241: "foot-or-bicycle", 242: "foot-zone", 244: "cycle-street", "244.1": "cycle-street",
  "244.2": "cycle-street-end", 245: "bus", 250: "closed", 251: "no-motors", 253: "no-trucks", 254: "no-bicycles", 255: "no-motors", 259: "no-foot", 260: "no-motors", 267: "no-entry",
  274: "speed-30", "274-10": "speed-10", "274-20": "speed-20", "274-50": "speed-50", "274.1": "zone-30", "274.2": "zone-30-end", 283: "no-stopping", 286: "no-parking",
  "290.1": "zone-no-stopping", 301: "priority-next", 306: "priority", 307: "priority-end", 314: "parking", "314.1": "parking", "314.2": "parking", 315: "parking", "325.1": "living-street",
  325: "living-street", 350: "crossing", 357: "dead-end", 432: "direction", 434: "direction", 438: "direction", 439: "direction", 455: "direction", 600: "barrier", e600: "barrier",
  605: "beacon", 626: "beacon", "1000-10": "note-left", "1000-20": "note-right", "1000-30": "note-both", "1000-32": "note-bicycle-both", "1010-58": "note-car", "1012-31": "note-end",
  "1020-30": "note-residents", "1022-10": "note-bicycle", "1024-14": "note-bus", 1026: "note", "1026-35": "note-delivery", "1040-30": "note-hours", "1042-33": "note-weekdays",
  1044: "note-wheelchair", 1050: "note-taxi", "1053-34": "note-verge", "1060-31": "note-verge",
};
// Where a stretch begins its arrow points to the road, where it ends away from it.
const TURNS: Record<string, number> = { 10: LEFT, 20: RIGHT, 30: BOTH };

/** A plate's picture as its tile holds it: 0 for one that is not drawn. */
export function signCode(code: string): number {
  const [, number = "", part = "", variant] = /^(e?\d+)(\.\d)?(?:-(\d+))?$/.exec(code) ?? [], head = number + part;
  const kind = SIGNS[head + "-" + variant] ?? SIGNS[head] ?? SIGNS[number] ?? (Number(number) >= 1000 ? "note" : undefined);
  if (!kind) return 0;
  const turn = kind === "no-stopping" || kind === "no-parking" || head === "314" ? TURNS[variant ?? ""] ?? 0 : 0;
  return (SURVEY_SIGNS.indexOf(kind) + 1) * 4 + turn;
}

/** Up to three plates as one number, top to bottom. */
export const packSigns = (codes: readonly number[]): number => codes.filter(Boolean).slice(0, 3).reduce((sum, code, i) => sum + code * SIGN_STEP ** i, 0);
/** The plates of a packed number. */
export const unpackSigns = (detail: number): number[] => [0, 1, 2].map((i) => Math.floor(detail / SIGN_STEP ** i) % SIGN_STEP).filter(Boolean);

/** The plates a survey row lists. */
export const signsOf = (codes: unknown): number => packSigns((typeof codes === "string" ? codes : "").split(",").map((part) => signCode(part.trim())));
/** Whether a survey row's pole bears the streets' names. */
export const bearsName = (codes: unknown): boolean => typeof codes === "string" && codes.split(",").some((part) => part.trim() === "437");
