// The simulation looks ahead one traffic count at a time. Only drivers who already set out can take part.
import { CITY_UNIT } from "@noopolis/model";
import type { RoadAccident, ThroughFlow } from "../../../core/index.ts";
import { accidentsPerDay, accidentWishes, cityAccidentRates, type AccidentWish } from "./city-accidents.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { planMeeting, streetsKm2, type AccidentStreets } from "./street-accident-plan.ts";
import { recordMotion } from "./street-accident-record.ts";
import { flowCars } from "./street-flow-cars.ts";
import { TOWN } from "./street-road-clock.ts";
import { buildSessionRoadTraffic, type SessionTrafficInput } from "./street-traffic-placement.ts";

interface Streets { city: string; sections: string[]; names: Record<string, string>; obstacles?: Record<number, number[]> }

/** The directed street under the driver at contact. Parallel carriageways can have different names. */
function roadUnder(meta: SessionTrafficInput, streets: Streets) {
  const links = meta.road!.links.split(",").map(Number), points = meta.road!.nodes.split(",").map(Number);
  return (x: number, z: number, heading: number) => {
    let best = Infinity, at = -1, nearby = 250 / CITY_UNIT, landmark = "";
    for (let k = 0; k < links.length; k += 2) {
      const a = links[k]! * 2, b = links[k + 1]! * 2;
      const dx = points[b]! - points[a]!, dz = points[b + 1]! - points[a + 1]!, len = Math.hypot(dx, dz);
      if (!len) continue;
      const px = x - points[a]!, pz = z - points[a + 1]!, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / (len * len)));
      const gap = Math.hypot(px - t * dx, pz - t * dz);
      const street = streets.names[streets.sections[k / 2]!];
      if (street && gap < nearby) { nearby = gap; landmark = street; }
      if (gap < best && dx * Math.cos(heading) + dz * Math.sin(heading) >= 0) { best = gap; at = k / 2; }
    }
    const key = streets.sections[at];
    const unnamed = "an unnamed road" + (landmark ? " near " + landmark : "");
    return key && best < 4 ? { section: "road/" + key, street: streets.names[key] ?? unnamed } : undefined;
  };
}

export const CLEAR_SECONDS = 180;

/** One schedule per pass. The local hour includes the time the city was already awake before opening. */
export function streetAccidents(meta: SessionTrafficInput, streets: Streets, seed: string, startMinute: number, seconds: number) {
  const view = buildSessionRoadTraffic(meta), rates = cityAccidentRates(streets.city);
  if (!view?.routes.length || !rates || !meta.road) return;
  const perDay = accidentsPerDay(rates, streetsKm2(view)), name = roadUnder(meta, streets), pace = TOWN * seconds;
  const taken = new Set<string>(), waiting = new Set<number>();
  // The truck and waiting cars travel beyond the section closed by the police. Keep two
  // recoveries on the same route apart, including the approach and the last partial tick.
  const routes = new Map<number, number[]>();
  const span = (CLEAR_SECONDS + seconds + Math.max(60, 3 * seconds)) * TOWN;
  const occupied = (route: number, tick: number) => routes.get(route)?.some(t => Math.abs(tick - t) < span) ?? false;
  let day = -1, wishes: AccidentWish[] = [];
  return (flow: ThroughFlow, residents: Record<string, number>): RoadAccident[] => {
    const from = flow.from * seconds, end = from + flow.every * seconds, result: RoadAccident[] = [];
    const today = Math.floor(from / 86400);
    if (day !== today) {
      taken.clear(); waiting.clear(); routes.clear();
      day = today;
      wishes = accidentWishes(perDay, seed, day).map(w => ({ ...w, second: day * 86400 + (w.second - startMinute * 60 + 86400) % 86400 }));
    }
    const last = (day + 1) * 86400 - CLEAR_SECONDS - seconds;
    const window = [from + 3 * seconds, Math.min(end, last)] as const;
    const roads: AccidentStreets = { view, rates, seed, window, occupied, scale: PEOPLE_SCALE, tickSeconds: 1 / TOWN,
      obstacles: streets.obstacles, out: () => residents, through: { flow, tick: flow.from, pace } };
    for (const wish of wishes) {
      // Traffic is counted afresh each quarter. Only a later count in the same local hour
      // can supply a missing pair. A silent hour cannot create a catch-up crash next hour.
      const due = wish.second < from && waiting.has(wish.seed)
        ? wish.second + Math.ceil((from - wish.second) / (end - from)) * (end - from) : wish.second;
      const hour = (s: number) => Math.floor((s + startMinute * 60) / 3600);
      if (due < from || due >= end || hour(wish.second) !== hour(due)) continue;
      const second = Math.min(window[1] - .01, Math.max(window[0], due));
      const kind = wish.kind === "single" || wish.kind === "parked" ? "rear" : wish.kind;
      const made = planMeeting(roads, { ...wish, second, kind }, 0, taken)
        ?? (kind !== "rear" && planMeeting(roads, { ...wish, second, kind: "rear" }, 0, taken));
      if (!made) { waiting.add(wish.seed); continue; }
      waiting.delete(wish.seed);
      if (made.tick / pace < flow.from + 1 || made.tick / TOWN > last) continue;
      const impact = made.crash.cars[0]!.track, k = Math.round(made.crash.contact / made.crash.step) * 5;
      const point = [made.at[0] + impact[k]! / CITY_UNIT, made.at[1] + impact[k + 1]! / CITY_UNIT] as const;
      const street = name(point[0], point[1], Math.PI / 2 - impact[k + 2]!);
      if (!street) continue;
      const cars = made.input.cars.map(({ at, speed, heading, brakes }, i) => {
        const { mode, route, travel } = made.starts[i]!, id = made.cars[i]!;
        taken.add(id);
        const visits = routes.get(route);
        if (!visits) routes.set(route, [made.tick]); else if (visits.at(-1) !== made.tick) visits.push(made.tick);
        return { id, mode, route, distance: travel, at, speed, heading, ...(brakes !== undefined && { brakes }) };
      });
      const tick = made.tick / pace, contact = made.contact / pace;
      const first = cars[0]!;
      const behind = flowCars(view, residents, seed, PEOPLE_SCALE, 1 / TOWN, roads.through).flatMap(car => {
        if (car.route.index !== first.route || taken.has(car.id) || !car.present?.(made.tick)) return [];
        const distance = car.travel(made.tick), gap = first.distance - distance;
        if (gap < 3 || gap > 70 || distance < 3) return [];
        const speed = (car.travel(made.tick + TOWN / 4) - distance) * 4 * CITY_UNIT;
        return speed >= 0 && speed < 17 ? [{ id: car.id, mode: car.mode, distance, speed }] : [];
      }).sort((a, b) => b.distance - a.distance);
      const queue: typeof behind = [];
      for (const car of behind) if ((queue.at(-1) ?? first).distance - car.distance > 3) {
        queue.push(car); taken.add(car.id);
      }
      const motion = recordMotion(made.crash, { cars, queue });
      result.push({ ...street, motion, impact: point, cars, queue, tick, contact, seed: wish.seed, at: made.at, mistake: made.mistake, clear: Math.ceil(tick + CLEAR_SECONDS / seconds) });
    }
    return result;
  };
}
