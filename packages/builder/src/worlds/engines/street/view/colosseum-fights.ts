// The fights on the sand of the Colosseum in the hours of the show, whenever no ships are there: four pairs at once with an
// umpire each, and hornblowers who sound when a bout begins and ends. A chunk of its own, fetched when the sand is in sight.
import { hash01 } from "../layout/pompeii-venue-crowd.ts";
import { BOUT_ENDS, BOUT_MIN, facing, fight, onSand, type Arena, type Fighting, type Sand, type UV } from "../layout/arena-fights.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { ARENA_A, SAND, type ColosseumSite } from "../layout/colosseum-plan.ts";
import type { Figure } from "../../../shared/three/index.ts";
import { onSandFigure, type Part } from "../three/arena-fighters.ts";

const RINGS: readonly UV[] = [[-24, -4], [-8, 6], [9, -6], [25, 3]], PAIRS = 10;
const ARENA: Arena = { rings: RINGS, gate: -ARENA_A - 7, mouth: -ARENA_A + 2, file: .75 };
const PAIR = Array.from({ length: PAIRS }, (_, p) => [`arena.gladiator.${p}.0`, `arena.gladiator.${p}.1`] as const);
const HORNS: readonly UV[] = [[-36, -4.5], [-36.6, -5.8], [-36, 4.5], [-36.6, 5.8]];

/** Everybody on the sand at a minute of the show; `seconds` goes on by itself. */
export function arenaFights(site: ColosseumSite, b: MapBuilding, minute: number, seconds: number): Figure[] {
  const f: Sand = { at: (u, v) => { const [x, , z] = site.put(u, v, SAND); return [x, z]; }, tunnelFloorY: (u, v) => site.put(u, v, SAND)[1] }, figures: Figure[] = [];
  const bout = Math.floor(minute / BOUT_MIN), t = minute - bout * BOUT_MIN, sounds = t < .5 || t > BOUT_ENDS && t < BOUT_ENDS + .5;
  const show = (person: Fighting, part: Part): void => { const figure = onSandFigure(person, part, seconds, sounds); if (figure) figures.push(figure); };
  const stands = (id: string, spot: UV, look: UV, part: Part): void => show({ id, at: onSand(f, spot), heading: facing(f, spot, look) }, part);
  RINGS.forEach((ring, i) => {
    fight(f, b, ARENA, PAIR[(bout * RINGS.length + i) % PAIRS]!, i, bout, t, (person) => show(person, person.id.endsWith("1") ? "murmillo" : "thraex"));
    stands(`arena.umpire.${i}`, [ring[0] + .4 + hash01("umpire" + i), ring[1] + 3.4], ring, "umpire");
  });
  HORNS.forEach((spot, i) => { stands(`arena.horn.${i}`, spot, [0, 0], "horn"); });
  return figures;
}
