// Where every resident is in every tick of a run: the seeded day of the building under lockdown. Each flat shops at Dia
// Market every 2 or 3 days, takes the rubbish down between 20:00 and 21:00, walks its dog morning and evening; people go
// down to the courtyard for the laundry, the children and a cigarette; the encargado sweeps both stairs and the
// courtyard every morning. Going down or up from floors 1 to 6 takes a tick in the flat's stair. Members of one flat meet
// at lunch and dinner. Chat members read the building group a few times a day. Schedules never depend on the rumor.
import { drawUnitForStream } from "../population/sha256.ts";
import type { RumorBuilding, RumorFlat } from "./building.ts";
import { RUMOR_PLACES, RUMOR_TICKS_PER_DAY, tickAt, type RumorPlace } from "./config.ts";

interface Visit { from: number; to: number; place: RumorPlace }

export interface RumorSchedule {
  readonly ticks: number;
  readonly people: number;
  /** `place[tick * people + who]` is an index into RUMOR_PLACES. */
  readonly place: Uint8Array;
  /** Lunch and dinner ticks, when the members of a flat at home meet. */
  readonly meals: readonly number[];
  /** Per resident, the sorted ticks they read the chat (empty for those not in it). */
  readonly checks: readonly (readonly number[])[];
}

const PLACE_CODE = new Map(RUMOR_PLACES.map((place, code) => [place, code]));
const code = (place: RumorPlace): number => PLACE_CODE.get(place) ?? 0;

/** The schedule of a run of `days` days drawn from `seed`. */
export function rumorSchedule(building: RumorBuilding, seed: string, days: number): RumorSchedule {
  const draw = (key: string): number => drawUnitForStream(`${seed}|${key}`);
  const pick = (key: string, from: number, to: number): number => from + Math.floor(draw(key) * (to - from + 1));
  const people = building.residents.length, ticks = days * RUMOR_TICKS_PER_DAY;
  const visits: Visit[][] = building.residents.map(() => []);
  // A visit is kept only when it overlaps nothing kept before it, so earlier kinds win.
  const keep = (who: number, list: readonly Visit[]): void => {
    const own = visits[who];
    if (!own || list.some((v) => v.from < 0 || v.to > ticks || own.some((o) => v.from < o.to && o.from < v.to))) return;
    own.push(...list);
  };
  // A trip from the flat: down the stair, the place, up the stair. The ground floor takes no stair.
  const trip = (flat: RumorFlat, start: number, place: RumorPlace, stay: number): Visit[] => {
    if (flat.core === "pb") return [{ from: start, to: start + stay, place }];
    const stair: RumorPlace = flat.core === "a" ? "stair-a" : "stair-b";
    return [{ from: start, to: start + 1, place: stair }, { from: start + 1, to: start + 1 + stay, place },
      { from: start + 1 + stay, to: start + 2 + stay, place: stair }];
  };
  const adults = (flat: RumorFlat): number[] => flat.members.filter((m) => !building.residents[m]?.child);
  const anyAdult = (flat: RumorFlat, key: string): number => {
    const list = adults(flat);
    return list[Math.floor(draw(key) * list.length)] ?? flat.members[0] ?? 0;
  };
  const periods = new Map(building.flats.map((flat) => {
    const period = 2 + Math.floor(draw(`shop-period|${flat.flat}`) * 2);
    return [flat.flat, { period, offset: Math.floor(draw(`shop-offset|${flat.flat}`) * period) }];
  }));

  for (let day = 0; day < days; day++) {
    const at = (key: string, h0: number, m0: number, h1: number, m1: number): number =>
      pick(`${key}|${day}`, tickAt(day, h0, m0), tickAt(day, h1, m1));
    building.residents.forEach((r, who) => {
      if (!r.encargado) return;
      keep(who, [{ from: tickAt(day, 8), to: tickAt(day, 8, 30), place: "stair-a" },
        { from: tickAt(day, 8, 30), to: tickAt(day, 9), place: "stair-b" },
        { from: tickAt(day, 9), to: tickAt(day, 10), place: "courtyard" }]);
    });
    for (const flat of building.flats) {
      const f = flat.flat, shop = periods.get(f);
      if (shop && (day + shop.offset) % shop.period === 0) {
        const who = anyAdult(flat, `shopper|${f}|${day}`);
        keep(who, wrapOut(trip(flat, at(`shop|${f}`, 9, 0, 19, 0), "line", pick(`queue|${f}|${day}`, 3, 8))));
      }
      if (flat.dog) for (const [walk, h0, h1] of [["am", 7, 8], ["pm", 18, 19]] as const) {
        keep(anyAdult(flat, `walker|${f}|${walk}|${day}`), trip(flat, at(`dog|${f}|${walk}`, h0, 15, h1, 45), "out",
          pick(`dog-stay|${f}|${walk}|${day}`, 3, 5)));
      }
      if (draw(`rubbish|${f}|${day}`) < 0.8) {
        keep(anyAdult(flat, `rubbish-who|${f}|${day}`), trip(flat, at(`rubbish-at|${f}`, 20, 0, 20, 55), "out", 1));
      }
    }
    building.residents.forEach((r, who) => {
      const flat = building.flats.find((x) => x.flat === r.flat);
      if (!flat) return;
      const chance = r.child ? 0.6 : 0.2;
      for (const [half, h0, h1] of [["am", 10, 11], ["pm", 16, 17]] as const) {
        if (draw(`yard|${r.id}|${half}|${day}`) >= chance) continue;
        keep(who, trip(flat, at(`yard-at|${r.id}|${half}`, h0, 0, h1, 45), "courtyard", pick(`yard-stay|${r.id}|${half}|${day}`, 2, 5)));
      }
      if (r.smoker) for (let n = 0; n < 3; n++) keep(who, trip(flat, at(`smoke|${r.id}|${n}`, 9, 0, 23, 0), "courtyard", 1));
    });
  }

  const place = new Uint8Array(ticks * people);
  visits.forEach((list, who) => {
    for (const v of list) for (let t = v.from; t < v.to; t++) place[t * people + who] = code(v.place);
  });
  const meals: number[] = [];
  for (let day = 0; day < days; day++) meals.push(tickAt(day, 13), tickAt(day, 21, 15));
  const checks = building.residents.map((r) => {
    if (!r.chat) return [];
    const set = new Set<number>();
    for (let day = 0; day < days; day++) {
      const n = pick(`checks|${r.id}|${day}`, 4, 8);
      for (let i = 0; i < n; i++) set.add(pick(`check|${r.id}|${day}|${i}`, tickAt(day, 8), tickAt(day, 23, 30)));
    }
    return [...set].sort((a, b) => a - b);
  });
  return { ticks, people, place, meals, checks };
}

// The walk to the supermarket and back is a tick on the street at each end of the queue.
function wrapOut(list: Visit[]): Visit[] {
  const line = list.find((v) => v.place === "line");
  if (!line) return list;
  const from = line.from, to = line.to;
  return list.map((v) => v === line ? { from: from + 1, to: to + 1, place: "line" as const } : v.from >= to
    ? { from: v.from + 2, to: v.to + 2, place: v.place } : v)
    .concat([{ from, to: from + 1, place: "out" }, { from: to + 1, to: to + 2, place: "out" }]);
}

/** The place of resident `who` in tick `tick`. */
export const placeOf = (schedule: RumorSchedule, tick: number, who: number): RumorPlace =>
  RUMOR_PLACES[schedule.place[tick * schedule.people + who] ?? 0] ?? "home";
