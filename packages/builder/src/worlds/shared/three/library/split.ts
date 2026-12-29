// Takes the people the library dresses out of the moving things of a frame: the crowd's walkers, waiting people and
// passengers and tour guides (only a robot guide holds up a flag). Named agents, children, cyclists, drivers, waiters,
// sleepers and people in rooms stay as they are.
import { MODEL_PER_METRE, robotSeatHeight } from "../../layout/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import type { Act, Figure } from "./frame.ts";

/** The seat of the library's sitting motion, metres over its floor. */
const SEAT = .45;
const INDOORS = 4;

/** World units a metre where bodies draw at `scale`. */
export const unitOfBodies = (scale: number): number => scale * MODEL_PER_METRE;

const dresses = (body: RobotBody | undefined, id: string | undefined): boolean =>
  !!id && id.includes(".") && body?.look?.look === "person" && !body.look.child && (body.posture === "standing" || body.posture === "seated")
  && !body.tray && !body.bed && !body.carrierMesh;

const acts: Readonly<Record<string, Act>> = { talking: "talk", listening: "listen", phone: "phone", sitting: "sit" };
export const actOf = (moving: boolean, activity: string | undefined, seated = false): Act => seated ? "sit" : moving ? "walk" : acts[activity ?? ""] ?? "stand";

/** The scale of a body without its look's own size: where its seat is measured. */
const bare = (body: RobotBody, scale: number): number => scale / (body.look?.scale ?? 1);

function walker(item: BodyTraffic, body: RobotBody, unit: number): Figure {
  const seated = body.posture === "seated", [x = 0, y = 0, z = 0] = item.at, sit = body.sit;
  const f: Figure = { id: body.id!, x, y, z, ahead: item.turn[0] ?? 1, across: item.turn[1] ?? 0, unit, act: actOf(!body.idle, body.activity, seated),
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

/** The figures of a frame's traffic, and the traffic without them. */
export function splitFigures(traffic: readonly BodyTraffic[] | undefined, unit: number, characters?: (id: string) => boolean): { rest: BodyTraffic[]; figures: Figure[] } {
  const rest: BodyTraffic[] = [], figures: Figure[] = [];
  for (const item of traffic ?? []) {
    const { body, riders } = item;
    if (body && dresses(body, body.id) && !item.indoors && item.standsOn === undefined && !((item.roomLight ?? 0) & 1) && !characters?.(body.id!)) {
      figures.push(walker(item, body, unit)); continue;
    }
    if (!riders?.some((r) => dresses(r, r.id) && r.posture === "seated")) { rest.push(item); continue; }
    const kept = riders.filter((r) => {
      if (!dresses(r, r.id) || r.posture !== "seated") return true;
      const [x = 0, y = 0, z = 0] = r.at, heading = r.heading ?? item.heading ?? 0;
      figures.push({ id: r.id, x, y: y + robotSeatHeight * bare(r, r.scale) - SEAT * unit, z, ahead: Math.cos(heading), across: Math.sin(heading), unit,
        act: "sit", stride: 0, room: ((r.roomLight ?? item.roomLight ?? 0) & INDOORS) ? 1 : 0 });
      return false;
    });
    rest.push({ ...item, riders: kept });
  }
  return { rest, figures };
}
