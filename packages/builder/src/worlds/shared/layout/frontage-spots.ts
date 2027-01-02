// Street frontage: staff stand in a place's lit windows, and a share of its visitors
// sit on the terrace. The share matches simfile's terraceShare. Nothing here is city-specific.
import type { Team } from "@noopolis/model";
import { isMindControlled } from "./mind-home-spots.ts";
import type { PlaceFrame } from "./place-frame.ts";
import { fromOrigin, headingToWorld, toWorld } from "./place-frame.ts";
import type { Point2 } from "./footprint-geometry.ts";
import type { Point3 } from "./street-turns.ts";
import { windowToneColor } from "./window-tones.ts";

export interface WindowFrontage { tone: string; from: string; to: string; slots?: number }
export interface TerraceFrontage { seats: number; from: string; to: string }
export interface PlaceFrontage { window?: WindowFrontage; terrace?: TerraceFrontage }

const minuteOf = (clock: string): number => {
  const [h = 0, m = 0] = clock.split(":").map(Number);
  return h * 60 + m;
};

/** Whether `minute` falls in a span that may cross midnight. */
export function frontageOpen(minute: number, from: string, to: string): boolean {
  const start = minuteOf(from), end = minuteOf(to), now = ((minute % 1440) + 1440) % 1440;
  if (start === end) return true;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

export function terraceShare(minute: number, terrace: TerraceFrontage, rain: number, temperature: number, weekend: boolean): number {
  if (!frontageOpen(minute, terrace.from, terrace.to)) return 0;
  if (rain >= 0.35) return 0.04;
  const hour = ((minute % 1440) + 1440) % 1440 / 60;
  const evening = hour >= 17 || hour < 1 ? 1 : hour >= 12 ? 0.45 : 0.2;
  const warm = temperature >= 18 ? 1 : temperature >= 12 ? 0.65 : 0.35;
  return Math.min(1, evening * warm * (weekend ? 1.25 : 1));
}

export interface FrontageSpot { id?: string; at: Point3; heading: number; posture?: "seated" | "standing"; glow?: string }

interface FaceFrame { x: number; z: number; yaw: number; rings: Point2[][] }
interface SpotBuilding { frame?: FaceFrame | undefined; entrance: Point3 }

/** Points along the street face. `outside` is the terrace; otherwise the lit window. */
export function streetFaceSpots(building: SpotBuilding, count: number, outside: boolean): FrontageSpot[] {
  if (count <= 0) return [];
  const frame = building.frame;
  if (!frame) {
    const [x, y, z] = building.entrance;
    return Array.from({ length: count }, (_, i) => ({
      at: [x + (i - (count - 1) / 2) * 0.7, outside ? y : y + 0.85, z + (outside ? 1.25 : -0.35)],
      heading: 0,
      ...(outside ? { posture: i % 2 ? "seated" as const : "standing" as const } : {}),
    }));
  }
  const ring = frame.rings[0] ?? [];
  let minX = Infinity;
  for (const p of ring) if (p[0] < minX) minX = p[0];
  let z0 = Infinity, z1 = -Infinity;
  for (const p of ring) if (p[0] < minX + 0.6) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  if (!Number.isFinite(z0)) { z0 = -1; z1 = 1; }
  const span = Math.max(0.8, z1 - z0);
  const x = minX + (outside ? -1.15 : -0.2);
  const plan = frame as PlaceFrame;
  const heading = headingToWorld(plan, Math.PI);
  return Array.from({ length: count }, (_, i) => {
    const z = z0 + span * ((i + 1) / (count + 1));
    const at = toWorld(plan, fromOrigin(plan, [x, z], outside ? 0.02 : 1.05));
    return { at, heading, ...(outside ? { posture: i % 2 ? "seated" as const : "standing" as const } : {}) };
  });
}

interface FrontMember { id: string }
interface FrontSite {
  id: string;
  members: readonly FrontMember[];
  building: SpotBuilding;
  group?: Team | undefined;
}
interface FrontAgent { id: string; moving: boolean; offstage?: boolean; place?: string | undefined }
interface FrontPose { id: string }

const spotCache = new WeakMap<SpotBuilding, { windows: FrontageSpot[]; terrace: FrontageSpot[] }>();

function windowsNear(site: FrontSite, figures: readonly MapWindow[], claimed?: Set<string>): FrontageSpot[] {
  const [ex, , ez] = site.building.entrance;
  const near = figures.filter((figure) => {
    if (claimed?.has(figure.id)) return false;
    const dx = figure.at[0] - ex, dz = figure.at[2] - ez;
    return dx * dx + dz * dz <= NEAR * NEAR;
  });
  near.sort((a, b) => {
    const da = (a.at[0] - ex) ** 2 + (a.at[2] - ez) ** 2;
    const db = (b.at[0] - ex) ** 2 + (b.at[2] - ez) ** 2;
    return da - db;
  });
  return near.map((figure) => ({ id: figure.id, at: figure.at, heading: figure.heading }));
}

export interface TerraceProp { id: string; at: Point3; heading: number }

function pavementSet(building: SpotBuilding, count: number, shift = 0): { people: FrontageSpot[]; tables: TerraceProp[] } {
  const people: FrontageSpot[] = [];
  const tables: TerraceProp[] = [];
  if (count <= 0) return { people, tables };
  const [ex, ey, ez] = building.entrance;
  const frame = building.frame;
  let ox = 0, oz = 1;
  if (frame) {
    const len = Math.hypot(ex - frame.x, ez - frame.z) || 1;
    ox = (ex - frame.x) / len;
    oz = (ez - frame.z) / len;
  }
  const heading = Math.atan2(-oz, -ox);
  const c = -ox, s = -oz;
  const tablesNeeded = Math.ceil(count / 2);
  for (let t = 0; t < tablesNeeded; t++) {
    const col = t % 3;
    const row = Math.floor(t / 3);
    const along = (col - 1) * 2.5 + shift;
    const out = 2.3 + row * 2.4;
    const tx = ex + ox * out - oz * along;
    const tz = ez + oz * out + ox * along;
    tables.push({ id: "", at: [tx, ey, tz], heading });
    for (const side of [-1, 1]) {
      if (people.length >= count) break;
      const standing = people.length % 5 === 0;
      const lx = standing ? -1.15 : 0;
      const lz = standing ? 0.7 : side * 0.55;
      people.push({
        at: [tx + c * lx - s * lz, standing ? ey : ey - 0.026, tz + s * lx + c * lz],
        heading: standing ? heading : Math.atan2(side * ox, -side * oz),
        posture: standing ? "standing" : "seated",
      });
    }
  }
  return { people, tables };
}

/** Crowd guests and a table for every pair, from the places' own visitors share. */
export function terraceCrowd(
  places: ReadonlyMap<string, FrontSite>,
  minute: number | undefined,
  weather: { rain?: number; temperature?: number } | null | undefined,
  weekend: boolean,
): { people: (FrontageSpot & { id: string })[]; tables: TerraceProp[] } {
  const people: (FrontageSpot & { id: string })[] = [];
  const tables: TerraceProp[] = [];
  if (minute === undefined) return { people, tables };
  let band = 0;
  for (const site of places.values()) {
    const terrace = (site.group?.frontage as PlaceFrontage | undefined)?.terrace;
    if (!terrace) continue;
    const rain = weather?.rain ?? 0;
    const temperature = weather?.temperature ?? (rain > 0 ? 8 : 16);
    const count = Math.floor(terrace.seats * terraceShare(minute, terrace, rain, temperature, weekend));
    const laid = pavementSet(site.building, count, (band - 1) * 9);
    band += 1;
    laid.people.forEach((spot, i) => people.push({ ...spot, id: "terrace." + site.id + "." + i }));
    laid.tables.forEach((table, i) => tables.push({ ...table, id: "table." + site.id + "." + i }));
  }
  return { people, tables };
}

function spotsFor(site: FrontSite, frontage: PlaceFrontage): { windows: FrontageSpot[]; terrace: FrontageSpot[] } {
  let cached = spotCache.get(site.building);
  if (!cached) {
    const glow = frontage.window ? windowToneColor(frontage.window.tone) : undefined;
    cached = {
      windows: streetFaceSpots(site.building, frontage.window?.slots ?? 4, false).map((spot) => ({ ...spot, ...(glow && { glow }) })),
      terrace: streetFaceSpots(site.building, frontage.terrace?.seats ?? 0, true),
    };
    spotCache.set(site.building, cached);
  }
  return cached;
}

/**
 * Moves people who are at a fronted place onto its windows and terrace.
 * Staff take windows while the shift is open. Visitors take terrace seats by the weather.
 */
export interface MapWindow { id: string; at: Point3; heading: number }

const NEAR = 18;

export function applyFrontage<P extends FrontPose>(
  poses: readonly P[],
  agents: readonly FrontAgent[],
  places: ReadonlyMap<string, FrontSite>,
  minute: number | undefined,
  weather: { rain?: number; temperature?: number } | null | undefined,
  weekend: boolean,
  mapWindows?: readonly MapWindow[],
  claimed?: Set<string>,
): (P & { at?: number[]; inside?: unknown; posture?: string })[] {
  if (minute === undefined) return [...poses];
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const posted = new Map<string, FrontageSpot>();
  const groups = new Map<string, FrontAgent[]>();
  for (const agent of agents) {
    if (agent.moving || agent.offstage || !agent.place) continue;
    const list = groups.get(agent.place);
    if (list) list.push(agent);
    else groups.set(agent.place, [agent]);
  }
  for (const [placeId, here] of groups) {
    const site = places.get(placeId);
    const frontage = site?.group?.frontage as PlaceFrontage | undefined;
    if (!site || !frontage) continue;
    const memberIds = new Set(site.members.map((member) => member.id));
    const staff = here.filter((agent) => memberIds.has(agent.id));
    const open = frontage.window && frontageOpen(minute, frontage.window.from, frontage.window.to);
    const near = open && mapWindows ? windowsNear(site, mapWindows, claimed) : [];
    const windows = open ? (near.length ? near : spotsFor(site, frontage).windows) : [];
    const extras = frontage.terrace ? [] : here.filter((agent) => !memberIds.has(agent.id));
    // Only the staff stand in the map's own windows; visitors stay inside.
    const windowPeople = (near.length ? staff : staff.length ? [...staff, ...extras] : here)
      .filter(person => !isMindControlled(person.id)).slice(0, windows.length);
    windows.forEach((spot, i) => {
      const person = windowPeople[i];
      if (!person) return;
      posted.set(person.id, spot);
      if (spot.id) claimed?.add(spot.id);
    });
  }
  if (!posted.size) return poses.map((pose) => pose);
  return poses.map((pose) => {
    const spot = posted.get(pose.id);
    const agent = byId.get(pose.id);
    if (!spot || !agent) return pose;
    return { ...pose, at: [...spot.at], heading: spot.heading, inside: undefined, offstage: false, moving: false,
      mode: "walk", posture: spot.posture ?? "standing",
      ...(spot.id?.startsWith("win.") ? { scale: 0.62, window: spot.id } : {}),
      ...(spot.glow ? { glow: spot.glow, roomLight: 1 } : {}) };
  });
}
