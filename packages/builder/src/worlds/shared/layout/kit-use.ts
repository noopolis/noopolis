// Which of a floor's kit fixtures are in use: someone stands still at the spot it is worked from (its "use" contact).
// A fixture in use shows its moving parts as used (`<id>/on`: the fridge door open, the hob aglow, the tap running)
// and one at rest shows them at rest (`<id>/off`); a view hides the other figure of each.
import type { PlacedFixture } from "./city-solids.ts";
import { fixturePoint, fixtureSheet, type FixtureName } from "./interior-kit.ts";

/** Someone on the floor: where their feet are and whether they are walking past. */
export interface Occupant { at: readonly number[]; walking: boolean }

/** The ids of the fixtures someone is using. */
export function fixturesInUse(fixtures: readonly PlacedFixture[], people: readonly Occupant[]): Set<string> {
  const used = new Set<string>();
  for (const f of fixtures) {
    const spot = f.id && fixtureSheet(f.name as FixtureName).contacts.use;
    if (!f.id || !spot) continue;
    const size = f.scale[1] ?? 1, [x, y, z] = fixturePoint([f.at[0] ?? 0, f.at[1] ?? 0, f.at[2] ?? 0], f.heading, spot, f.scale);
    if (people.some((p) => !p.walking && Math.hypot((p.at[0] ?? 0) - x, (p.at[2] ?? 0) - z) < .45 * size && Math.abs((p.at[1] ?? 0) - y) < size))
      used.add(f.id);
  }
  return used;
}

/** Whether a figure is one of a fixture's moving parts that should not show: a part in use while nobody uses it, a part
 * at rest while someone does. Undefined for any other figure. */
export function hiddenFixturePart(figure: string, used: ReadonlySet<string>): boolean | undefined {
  const on = figure.endsWith("/on"), off = figure.endsWith("/off");
  if ((!on && !off) || !figure.includes("kit/")) return undefined;
  return used.has(figure.slice(0, on ? -3 : -4)) ? off : on;
}
