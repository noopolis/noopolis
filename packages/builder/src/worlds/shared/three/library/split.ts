// Takes the people the library dresses out of the moving things of a frame: the crowd's walkers, waiting people and
// passengers, tour guides (only a robot guide holds up a flag), and named agents in the street, on a ride and in the rooms
// of an open floor. Children, cyclists, drivers, waiters, sleepers, who stands at a window for the street and whoever
// serves, scans, checks or smokes stay as they are.
import { MODEL_PER_METRE, robotSeatHeight } from "../../layout/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import type { CityMesh, SeatedBody } from "../city-mesh.ts";
import type { LiveLooks } from "../../../core/index.ts";
import type { Act, Figure } from "./frame.ts";

/** The seat of the library's sitting motion, metres over its floor. */
const SEAT = .45;
const INDOORS = 4;

/** World units a metre where bodies draw at `scale`. */
export const unitOfBodies = (scale: number): number => scale * MODEL_PER_METRE;

const acts: Readonly<Record<string, Act>> = { talking: "talk", listening: "listen", phone: "phone", sitting: "sit", chat: "talk", call: "phone", scroll: "phone", meme: "phone" };
/** Leaning out of an open window: no motion of the library reaches over the sill. */
const outside: ReadonlySet<string> = new Set(["applaud", "cheer", "pots"]);
/** Whether a named agent wears the library: a person without a figure of their own (a character of their own). */
const wearsNamed = (id: string, looks: LiveLooks | undefined): boolean => !!looks && !looks.character?.(id);
/** What a named agent does that a motion of the library shows; the rest keeps the figure that does it. */
const shows = (body: RobotBody): boolean => (!body.activity || body.activity in acts || body.activity === "browsing") && !outside.has(body.rest?.act ?? "");
const dresses = (body: RobotBody | undefined, id: string | undefined, looks?: LiveLooks): boolean =>
  !!id && (id.includes(".") || wearsNamed(id, looks) && !!body && shows(body)) && body?.look?.look === "person" && !body.look.child && (body.posture === "standing" || body.posture === "seated" || body.posture === "working")
  && !body.tray && !body.bed && !body.carrierMesh;

export const actOf = (moving: boolean, activity: string | undefined, seated = false): Act => seated ? "sit" : moving ? "walk" : acts[activity ?? ""] ?? "stand";

/** The scale of a body without its look's own size: where its seat is measured. */
const bare = (body: RobotBody, scale: number): number => scale / (body.look?.scale ?? 1);

function walker(item: BodyTraffic, body: RobotBody, unit: number): Figure {
  const seated = body.posture === "seated", [x = 0, y = 0, z = 0] = item.at, sit = body.sit;
  if (item.indoors) unit = unitOfBodies(bare(body, item.scale)); // people stand smaller under a low ceiling
  const f: Figure = { id: body.id!, x, y, z, ahead: item.turn[0] ?? 1, across: item.turn[1] ?? 0, unit, act: actOf(!body.idle, body.activity ?? body.rest?.act, seated),
    stride: body.stride ?? 0, room: (item.roomLight ?? 0) & INDOORS ? 1 : 0 };
  if (!seated) return f;
  f.y = y + robotSeatHeight * bare(body, item.scale) - SEAT * unit;
  if (sit && sit.settled < 1) {
    const t = sit.settled, [sx, sy, sz] = sit.stand;
    f.x = sx + (f.x - sx) * t; f.y = sy + (f.y - sy) * t; f.z = sz + (f.z - sz) * t;
    if (t < .4) f.act = "stand";
  }
  return f;
}

function named(f: Figure, looks: LiveLooks | undefined): Figure {
  if (!f.id.includes(".")) f.profile = looks?.profile?.(f.id);
  return f;
}

/** The figures of a frame's traffic, and the traffic without them. */
export function splitFigures(traffic: readonly BodyTraffic[] | undefined, unit: number, looks?: LiveLooks): { rest: BodyTraffic[]; figures: Figure[] } {
  const rest: BodyTraffic[] = [], figures: Figure[] = [];
  for (const item of traffic ?? []) {
    const { body, riders } = item;
    if (body && dresses(body, body.id, looks) && item.standsOn === undefined && !((item.roomLight ?? 0) & 1)) {
      // A named agent melts into the mark of the map: past the middle of it only the mark is left.
      if (body.id!.includes(".") || (item.alpha ?? 1) > .5) figures.push(named(walker(item, body, unit), looks));
      continue;
    }
    if (!riders?.some((r) => dresses(r, r.id, looks) && r.posture === "seated")) { rest.push(item); continue; }
    const kept = riders.filter((r) => {
      if (!dresses(r, r.id, looks) || r.posture !== "seated") return true;
      const [x = 0, y = 0, z = 0] = r.at, heading = r.heading ?? item.heading ?? 0;
      figures.push(named({ id: r.id, x, y: y + robotSeatHeight * bare(r, r.scale) - SEAT * unit, z, ahead: Math.cos(heading), across: Math.sin(heading), unit,
        act: "sit", stride: 0, room: ((r.roomLight ?? item.roomLight ?? 0) & INDOORS) ? 1 : 0 }, looks));
      return false;
    });
    rest.push({ ...item, riders: kept });
  }
  return { rest, figures };
}

/** What a frame opens of a building: its floors, and the furnished bodies in them that are not drawn. */
interface Opened { layers: readonly { mesh: CityMesh; alpha: number; first?: number; end?: number; hidden?: ReadonlySet<string> }[]; hidden?: ReadonlySet<string> | null }

const sits = (body: SeatedBody, looks: LiveLooks): boolean => !looks.child?.(body.id) && body.posture !== "sleeping" && looks(body.id) === "person" && !looks.character?.(body.id);

/** The people who sit, work or stand in the open floors, and those floors without them. */
export function roomFigures<O extends Opened>(overlay: O | undefined, looks: LiveLooks | undefined): { overlay: O | undefined; figures: Figure[] } {
  const figures: Figure[] = [];
  if (!looks || !overlay?.layers.some((l) => l.mesh.robotBodies.length)) return { overlay, figures };
  const layers = overlay.layers.map((layer) => {
    const { mesh, alpha, first = 0, end = Infinity } = layer, before = layer.hidden ?? overlay.hidden, gone = new Set(before);
    for (const body of mesh.robotBodies) {
      if (gone.has(body.id) || !sits(body, looks) || !mesh.figures.get(body.id)?.some(([a, b]) => a < end && b > first)) continue;
      gone.add(body.id);
      // A floor fades in as it opens: its people come with the second half of it.
      if (alpha <= .5) continue;
      const seated = body.posture === "seated", unit = unitOfBodies(body.scale), [x = 0, y = 0, z = 0] = body.at;
      figures.push(named({ id: body.id, x, y: seated ? y + robotSeatHeight * body.scale - SEAT * unit : y, z, ahead: Math.cos(body.heading), across: Math.sin(body.heading),
        unit, act: actOf(false, body.rest?.act, seated), stride: 0, room: 1 }, looks));
    }
    return gone.size > (before?.size ?? 0) ? { ...layer, hidden: gone } : layer;
  });
  return { overlay: { ...overlay, layers }, figures };
}
