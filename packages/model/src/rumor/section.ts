// The building as a cutaway, in section units: floors 1 to 6 stacked over the ground floor, flats A to C left of stair A,
// the courtyard between the two stairs on the ground, flats D to F right of stair B, and the street with the Dia queue
// to the right. Simfile records it as the run's motion track and the browser draws the same positions.
import type { RumorBuilding } from "./building.ts";
import { placeOf, type RumorSchedule } from "./schedule.ts";

export const SECTION_BOUNDS = { min: [0, 0] as [number, number], max: [22, 7.5] as [number, number] };
export const SECTION_COLUMNS: Readonly<Record<string, number>> = { A: 1, B: 2.5, C: 4, D: 13, E: 14.5, F: 16, PB: 2.5 };
export const SECTION_STAIRS = { a: 5.75, b: 11.25 } as const;
export const SECTION_COURTYARD = { from: 7, to: 10 } as const;
export const SECTION_STREET = { out: 17.75, line: 18.75 } as const;

/** The centre of a flat's cell. */
export const flatCenter = (flat: string, floor: number): [number, number] =>
  [SECTION_COLUMNS[flat === "PB" ? "PB" : flat.slice(-1)] ?? 0, floor + 0.5];

/** Where each resident stands in tick `t`, in section units. */
export function sectionPositions(building: RumorBuilding, schedule: RumorSchedule, t: number): [number, number][] {
  const tick = Math.max(0, Math.min(schedule.ticks - 1, t));
  const queue: { who: number; since: number }[] = [];
  for (let who = 0; who < schedule.people; who++) {
    if (placeOf(schedule, tick, who) !== "line") continue;
    let since = tick;
    while (since > 0 && placeOf(schedule, since - 1, who) === "line") since--;
    queue.push({ who, since });
  }
  queue.sort((x, y) => x.since - y.since || x.who - y.who);
  return building.residents.map((r, who): [number, number] => {
    const place = placeOf(schedule, tick, who), [fx, fy] = flatCenter(r.flat, r.floor);
    const slot = building.flats.find((f) => f.flat === r.flat)?.members.indexOf(who) ?? 0;
    if (place === "home") return [fx - 0.45 + (slot % 4) * 0.3, fy - 0.15];
    if (place === "stair-a" || place === "stair-b") return [SECTION_STAIRS[place === "stair-a" ? "a" : "b"] + (slot % 2) * 0.3 - 0.15, fy - 0.15];
    if (place === "courtyard") {
      const span = SECTION_COURTYARD.to - SECTION_COURTYARD.from;
      return [SECTION_COURTYARD.from + 0.25 + ((who * 7) % 12) * (span - 0.5) / 11, 0.2 + ((who * 5) % 3) * 0.2];
    }
    if (place === "line") return [Math.min(SECTION_BOUNDS.max[0] - 0.2, SECTION_STREET.line + queue.findIndex((q) => q.who === who) * 0.55), 0.35];
    return [SECTION_STREET.out, 0.35];
  });
}
