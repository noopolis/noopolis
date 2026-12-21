// Record-keyed statue placements for the Apollo court, the Fortuna Augusta cella niches and the Capitolium base.
// Positions are metres in the temple's own frame. Each placement is as firm as its record: see placement and label.
import type { Facing } from "./pompeii-sacred-figures.ts";
import type { Placement } from "./pompeii-sacred-placement.ts";

export interface ApolloCourt {
  lenM: number;
  /** Distance of the colonnade line from the court axis, metres. */
  colAbsV: number;
  /** +1 when +u points south (the temple steps face south), else -1. */
  south: 1 | -1;
  /** +1 when +v points east, else -1. */
  east: 1 | -1;
}

/** Mau 1899: six statues stood on the step in front of the colonnade, in pairs facing across the court. Column numbers are inferred. */
export function apolloCourtPlacements(c: ApolloCourt): Placement[] {
  const atColumn = (k: number): number => c.south * c.lenM * (0.42 - (0.84 * (k - 1)) / 8);
  const v = (side: 1 | -1): number => side * (c.colAbsV - 1.0);
  const faceIn = (side: 1 | -1): Facing => (side > 0 ? "-v" : "+v");
  const east = c.east, west = -c.east as 1 | -1;
  return [
    { id: "apollo-hermaphrodite", u: atColumn(3), v: v(east), facing: faceIn(east) },
    { id: "apollo-venus-statue", u: atColumn(3), v: v(west), facing: faceIn(west) },
    { id: "apollo-herm-mercury", u: atColumn(5), v: v(east), facing: faceIn(east) },
    { id: "apollo-bronze-apollo", u: atColumn(7), v: v(east), facing: faceIn(east) },
    { id: "apollo-bronze-diana", u: atColumn(7), v: v(west), facing: faceIn(west) },
  ];
}

/** Niche contents of the Fortuna Augusta cella. Which niche held which statue is not recorded, so the order is a choice. */
const FORTUNA_NICHES: readonly (readonly [string, string])[] = [
  ["fortuna-niche-tullius", "fortuna-niche-augustus"],
  ["fortuna-niche-priestess", "fortuna-niche-fourth"],
];

export function fortunaNichePlacement(row: 0 | 1, side: -1 | 1, u: number, v: number, z: number): Placement {
  const pair = FORTUNA_NICHES[row] ?? FORTUNA_NICHES[0] ?? ["fortuna-niche-fourth", "fortuna-niche-fourth"];
  return { id: side < 0 ? pair[0] : pair[1], u, v, z, facing: side < 0 ? "+v" : "-v", baseM: 0, footM: 0.01 };
}

/** The Capitoline triad stands on one raised base in the cella, facing the Forum steps. */
export const CAPITOLIUM_TRIAD: readonly string[] = ["capitolium-triad-juno", "capitolium-triad-jupiter", "capitolium-triad-minerva"];

/** Two equestrian statues stood at the sides of the base (park guide p. 87). Their exact spots are unknown: one per front corner. */
export function capitoliumEquestrians(lenM: number, widM: number, south: 1 | -1, podM: number): Placement[] {
  return ([-1, 1] as const).map((side) => ({
    id: "capitolium-equestrian-pair", u: south * lenM * 0.31, v: side * widM * 0.44, z: podM, facing: south > 0 ? "+u" : "-u", baseM: 0.5, footM: 1.3,
  }));
}
