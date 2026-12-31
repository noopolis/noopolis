// Takes the people the library dresses out of the moving things of a frame: the crowd's walkers, waiting people and
// passengers, who rides a bike or a scooter, tour guides (only a robot guide holds up a flag), and named agents in the
// street, on a ride and in the rooms of an open floor. Children on seats and in rooms, drivers, waiters, sleepers, who stands at a window for the street and whoever
// serves, scans, checks or smokes stay as they are.
import type { OutfitId } from "@noopolis/model";
import { MODEL_PER_METRE, robotSeatHeight, type SceneCamera } from "../../layout/index.ts";
import type { BodyTraffic, RobotBody } from "../body-parts.ts";
import type { TrafficItem } from "../scene-input.ts";
import type { SeatedRider } from "../robot-body-render.ts";
import type { CityMesh, SeatedBody } from "../city-mesh.ts";
import type { LiveLooks } from "../../../core/index.ts";
import { personOf } from "../look-person-traits.ts";
import { CHILD, fileOf } from "./child.ts";
import { chooseHousehold, isCovered } from "./choice.ts";
import { loadedPeople, tallEnough } from "./gate.ts";
import { guest, ROMAN_SEAT, type Act, type Choice, type Figure, type Library, type Ride } from "./frame.ts";
import type { LibraryPerson, Triple } from "./pack.ts";

export interface HomeResident {
  readonly id: string;
  readonly choice: Choice;
  readonly child: boolean;
  readonly hair: Triple;
}

const linear = (v: number): number => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const linearRgb = (packed: number): Triple => [linear((packed >> 16 & 255) / 255), linear((packed >> 8 & 255) / 255), linear((packed & 255) / 255)];
const lumaRgb = ([r, g, b]: Triple): number => .2126 * r + .7152 * g + .0722 * b;
/** Hair colour for bed-time cap replacement: keep a body's real dark hair/beard colour, never a skin-toned fallback. */
export function bedHairOf(choice: Choice, bornHair: number): Triple {
  if (isCovered(fileOf(choice.person.id)) && lumaRgb(choice.person.hair) < .12) return choice.person.hair;
  const raw = linearRgb(bornHair), g = lumaRgb(raw) * .45 + .006;
  const soft: Triple = [raw[0] * .55 + g, raw[1] * .55 + g, raw[2] * .55 + g];
  if (!isCovered(fileOf(choice.person.id))) return soft;
  const lum = lumaRgb(soft), k = lum > .09 ? .09 / lum : 1;
  return [soft[0] * k, soft[1] * k, soft[2] * k];
}

/** The seat of the library's sitting motion, metres over its floor. */
const SEAT = .45;
/** How high a desk with a keyboard stands over its seat, metres, for the library's typing motion; a school desk is higher. */
const DESK = .27, REACH = .05;
const INDOORS = 4;
/** How somebody sits on each two-wheeler of the fleet (vehicles/*.glb): where its bar and pedals are from its saddle. */
const rides: Readonly<Record<string, Ride>> = { omafiets: "ride", "racer-bike": "ride", bicycle: "ridelow", "e-bike": "ridelow", "cargo-bike": "ridebox",
  "bakfiets-family": "ridebox", "bakfiets-freight": "ridebox", motorcycle: "scooter", moped: "scooter", "e-moped": "scooter" };

/** World units a metre where bodies draw at `scale`. */
export const unitOfBodies = (scale: number): number => scale * MODEL_PER_METRE;
/** Whether a body in the picture is near enough to be worth the file of the bodies: in an old city, tall enough to be seen. */
export function somebodyNear(all: readonly TrafficItem[] | undefined, camera: SceneCamera, { unit, romans }: { readonly unit: number; readonly romans?: boolean }): boolean {
  const eye = camera.perspective?.eye;
  return !!all?.some(({ body, riders, at }) => {
    if (!body && !riders?.length) return false;
    const { x, y } = camera.project(at);
    if (x < -16 || y < -16 || x > camera.w + 16 || y > camera.h + 48) return false;
    if (romans) return tallEnough(camera, eye ? Math.hypot(at[0]! - eye[0]!, at[1]! - eye[1]!, at[2]! - eye[2]!) : 0, unit);
    return eye ? Math.hypot(at[0]! - eye[0]!, at[2]! - eye[2]!) < 18 : camera.scale * unit > 12;
  });
}

const acts: Readonly<Record<string, Act>> = { talking: "talk", listening: "listen", phone: "phone", sitting: "sit", chat: "talk", call: "phone", scroll: "phone", meme: "phone" };
/** Leaning out of an open window: no motion of the library reaches over the sill. */
const outside: ReadonlySet<string> = new Set(["applaud", "cheer", "pots"]);
/** Whether a named agent wears the library: a person without a figure of their own (a character of their own). */
const wearsNamed = (id: string, looks: LiveLooks | undefined): boolean => !!looks && !looks.character?.(id);
type Dress = Library["dress"];
/** What an ancient city has somebody wear: by the period, else by their role. */
export const outfitFor = (looks: LiveLooks | undefined, id: string): OutfitId | undefined => looks?.periodOutfit?.(id) ?? looks?.roleOutfit?.(id);
/** What a named agent does that a motion of the library shows; the rest keeps the figure that does it. */
const shows = (body: RobotBody): boolean => (!body.activity || body.activity in acts || body.activity === "browsing") && !outside.has(body.rest?.act ?? "");
const isChild = (body: RobotBody | undefined, id: string, looks?: LiveLooks): boolean => !!body?.look?.child || !!looks?.child?.(id);
const dresses = (body: RobotBody | undefined, id: string | undefined, looks?: LiveLooks, dress?: Dress, children = false): boolean =>
  !!id && (!dress || !!dress(id, outfitFor(looks, id), looks?.profile?.(id)?.presents, isChild(body, id, looks))) && (id.includes(".") || wearsNamed(id, looks) && !!body && (children ? !outside.has(body.rest?.act ?? "") : shows(body))) && body?.look?.look === "person" && (children || !body.look.child || body.posture === "standing" && body.idle === false) && (body.posture === "standing" || body.posture === "seated" || body.posture === "working" || body.posture === "riding")
  && body.rest?.act !== "linen" && !body.tray && !body.bed && (!body.carrierMesh || body.posture === "riding");

export const actOf = (moving: boolean, activity: string | undefined, seated = false): Act => seated ? "sit" : moving ? "walk" : acts[activity ?? ""] ?? "stand";

/** What somebody on a seat does: at a desk their hands are on the keys. */
const seatedAct = (rest: RobotBody["rest"], unit: number): Act =>
  rest?.kind === "desk" && !rest.act && rest.top !== undefined && Math.abs(rest.top / unit - DESK) < REACH ? "type" : "sit";

/** The scale of a body without its look's own size: where its seat is measured. */
const bare = (body: RobotBody, scale: number): number => scale / (body.look?.scale ?? 1);

function walker(item: BodyTraffic, body: RobotBody, unit: number): Figure {
  const seated = body.posture === "seated", [x = 0, y = 0, z = 0] = item.at, sit = body.sit;
  if (item.indoors) unit = unitOfBodies(bare(body, item.scale)); // people stand smaller under a low ceiling
  const f: Figure = { id: body.id!, x, y, z, ahead: item.turn[0] ?? 1, across: item.turn[1] ?? 0, unit, act: actOf(!body.idle, body.activity ?? body.rest?.act, seated),
    stride: body.stride ?? 0, room: (item.roomLight ?? 0) & INDOORS ? 1 : 0 };
  if (body.look?.child) f.child = true;
  if (!seated) return f;
  f.act = seatedAct(body.rest, unit);
  f.y = y + robotSeatHeight * (body.look?.child ? item.scale : bare(body, item.scale)) - SEAT * unit * (body.look?.child ? CHILD : 1);
  if (sit && sit.settled < 1) {
    const t = sit.settled, [sx, sy, sz] = sit.stand;
    f.x = sx + (f.x - sx) * t; f.y = sy + (f.y - sy) * t; f.z = sz + (f.z - sz) * t;
    f.act = t < .4 ? "stand" : "sit";
  }
  return f;
}

/** Who rides a two-wheeler: on its saddle, with its lean, and pedalling as far as it rolled. */
function rider(item: BodyTraffic, r: RobotBody & Pick<SeatedRider, "id" | "at" | "scale">, act: Ride): Figure {
  const unit = unitOfBodies(bare(r, r.scale)), [ahead = 1, across = 0] = item.turn, [x = 0, y = 0, z = 0] = r.at, lean = item.rig?.[1] ?? 0;
  const ground = item.at[1]!, high = y + robotSeatHeight * bare(r, r.scale) - SEAT * unit - ground, aside = high * Math.sin(lean);
  return { id: r.id, x: x - across * aside, y: ground + high * Math.cos(lean), z: z + ahead * aside, ahead, across, unit, act, stride: item.travel ?? 0, room: 0, lean };
}

/** `step`: how far under a stone seat the tread for the feet lies, world units. */
function named(f: Figure, looks: LiveLooks | undefined, dress?: Dress, persons?: readonly LibraryPerson[], step?: number): Figure {
  if (dress) { f.wears = dress(f.id, outfitFor(looks, f.id), looks?.profile?.(f.id)?.presents, f.child); if (f.act === "sit" || f.act === "type") { f.y += (SEAT - ROMAN_SEAT) * f.unit; if (step !== undefined) f.low = Math.max(0, ROMAN_SEAT - step / f.unit); } guest.plays?.(f); return f; }
  if (!f.id.includes(".")) {
    f.profile = looks?.profile?.(f.id);
    if (persons && looks?.household?.(f.id)) f.wears = chooseHousehold(f.id, persons, looks, !!f.child);
  }
  return f;
}

/** The figures of a frame's traffic, and the traffic without them. */
export function splitFigures(traffic: readonly (BodyTraffic & { readonly model?: string })[] | undefined, unit: number, looks?: LiveLooks, eye?: readonly number[], glow = 0, dress?: Dress, homePersons?: readonly LibraryPerson[], pyjamas?: ReadonlySet<string>, allPersons?: readonly LibraryPerson[]): { rest: BodyTraffic[]; figures: Figure[]; home?: ReadonlyMap<string, HomeResident> } {
  const rest: BodyTraffic[] = [], figures: Figure[] = [];
  const home = homePersons ? new Map<string, HomeResident>() : undefined;
  const cast = allPersons ?? homePersons;
  for (const item of traffic ?? []) {
    const { body, riders } = item;
    const inHome = !!(home && body && !dress && item.indoors && ((item.roomLight ?? 0) & INDOORS) && body.id && !body.id.includes(".") && body.look?.look === "person" && !looks?.character?.(body.id));
    if (inHome && (body!.bed || pyjamas?.has(body!.id!) || body!.rest?.act === "linen")) {
      const child = !!(body!.look!.child || looks?.child?.(body!.id!)), profile = looks?.profile?.(body!.id!);
      const choice = chooseHousehold(body!.id!, homePersons!, looks, child);
      const born = personOf(body!.id!, child, profile);
      home!.set(body!.id!, { id: body!.id!, choice, child, hair: bedHairOf(choice, born.palette[1]!) });
      rest.push(item);
      continue;
    }
    const ride = item.model === undefined ? undefined : rides[item.model];
    if (body && body.posture !== "riding" && (inHome || !(item.indoors && body.look?.child)) && dresses(body, body.id, looks, dress, inHome) && item.standsOn === undefined && !((item.roomLight ?? 0) & 1)) {
      // A named agent melts into the mark of the map: past the middle of it only the mark is left.
      if (body.id!.includes(".") || (item.alpha ?? 1) > .5) figures.push(named(walker(item, body, unit), looks, dress, cast, body.rest?.step));
      continue;
    }
    // Until the file of a bike is in, its rider is the body of the whole.
    if (ride && body?.carrierMesh && body.at && body.id && !dress && dresses(body, body.id, looks)) {
      const cyclist = named(rider(item, { ...body, id: body.id, at: body.at, scale: item.scale * (body.look?.scale ?? 1) }, ride), looks, undefined, cast);
      const vehicle = { ...item, body: undefined, mesh: body.carrierMesh };
      figures.push(cyclist);
      rest.push(vehicle);
      loadedPeople()?.pedals(vehicle, cyclist, rest, eye, glow);
      continue;
    }
    const sitting = (r: SeatedRider): boolean => r.posture === "seated" || r.posture === "riding" && !!ride && !dress;
    if (!riders?.some((r) => dresses(r, r.id, looks, dress) && sitting(r))) { rest.push(item); continue; }
    let cyclist: Figure | undefined;
    const kept = riders.filter((r) => {
      if (!dresses(r, r.id, looks, dress) || !sitting(r)) return true;
      if (r.posture === "riding") { figures.push(cyclist = named(rider(item, r, ride!), looks, undefined, cast)); return false; }
      const [x = 0, y = 0, z = 0] = r.at, heading = r.heading ?? item.heading ?? 0;
      figures.push(named({ id: r.id, x, y: y + robotSeatHeight * bare(r, r.scale) - SEAT * unit, z, ahead: Math.cos(heading), across: Math.sin(heading), unit,
        act: "sit", stride: 0, room: ((r.roomLight ?? item.roomLight ?? 0) & INDOORS) ? 1 : 0 }, looks, dress, cast));
      return false;
    });
    const vehicle = { ...item, riders: kept };
    rest.push(vehicle);
    if (cyclist) loadedPeople()?.pedals(vehicle, cyclist, rest, eye, glow);
  }
  return home ? { rest, figures, home } : { rest, figures };
}

/** The traffic without the people a scene of this frame draws itself. */
export const unstaged = <T extends object>(traffic: readonly T[] | undefined, staged: ReadonlySet<string> | undefined): readonly T[] | undefined =>
  staged ? traffic?.filter((item) => !staged.has((item as { body?: RobotBody | undefined }).body?.id ?? "")) : traffic;

/** What a frame opens of a building: its floors, and the furnished bodies in them that are not drawn. */
interface Opened { layers: readonly { mesh: CityMesh; alpha: number; first?: number; end?: number; hidden?: ReadonlySet<string> }[]; hidden?: ReadonlySet<string> | null }

const sits = (body: SeatedBody, looks: LiveLooks, children = false): boolean =>
  (children || !looks.child?.(body.id)) && body.posture !== "sleeping" && looks(body.id) === "person" && !looks.character?.(body.id);

/** The people who sit, work or stand in the open floors, and those floors without them. */
export function roomFigures<O extends Opened>(overlay: O | undefined, looks: LiveLooks | undefined, dress?: Dress, children = false, persons?: readonly LibraryPerson[]): { overlay: O | undefined; figures: Figure[] } {
  const figures: Figure[] = [];
  if (!looks || !overlay?.layers.some((l) => l.mesh.robotBodies.length)) return { overlay, figures };
  const layers = overlay.layers.map((layer) => {
    const { mesh, alpha, first = 0, end = Infinity } = layer, before = layer.hidden ?? overlay.hidden, gone = new Set(before);
    for (const body of mesh.robotBodies) {
      if (gone.has(body.id) || !sits(body, looks, children) || dress && !dress(body.id, outfitFor(looks, body.id), looks?.profile?.(body.id)?.presents) || !mesh.figures.get(body.id)?.some(([a, b]) => a < end && b > first)) continue;
      gone.add(body.id);
      // A floor fades in as it opens: its people come with the second half of it.
      if (alpha <= .5) continue;
      const child = !!looks.child?.(body.id), seated = body.posture === "seated", unit = unitOfBodies(child ? body.scale / .77 : body.scale), [x = 0, y = 0, z = 0] = body.at;
      figures.push(named({ id: body.id, x, y: seated ? y + robotSeatHeight * body.scale - SEAT * unit * (child ? CHILD : 1) : y, z, ahead: Math.cos(body.heading), across: Math.sin(body.heading),
        unit, act: seated ? seatedAct(body.rest, unit) : actOf(false, body.rest?.act), stride: 0, room: 1, ...(child && { child: true }) }, looks, dress, persons, body.rest?.step));
    }
    return gone.size > (before?.size ?? 0) ? { ...layer, hidden: gone } : layer;
  });
  return { overlay: { ...overlay, layers }, figures };
}
