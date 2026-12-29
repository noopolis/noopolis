// The figures in the arches of the second and third storey: coins of Titus show one in every opening. Which gods and heroes
// they were is not known, so the set is ours: marble figures that stand in Rome's own streets, one after the other.
import { ancientPaint, type CitySolids } from "../../../shared/layout/index.ts";
import { standingStatueFar } from "./ancient-statue-instances.ts";
import { standingStatue, statuePedestal, type StandingStatueOptions } from "./ancient-statue-kit.ts";
import { BAYS, STOREYS, type ColosseumSite } from "./colosseum-plan.ts";

const MARBLE = ancientPaint("whiteMarble", "#e2dac9"), CLOTH = ancientPaint("whiteMarble", "#d2c8b4"), PLINTH = ancientPaint("limestone", "#cdbfa4");
/** The height of a figure, of the block it stands on, and how far inside the wall its middle is, metres. */
export const FIGURE = 3.7, BLOCK = .9, INSIDE = 1.2;
const FIGURES: readonly Pick<StandingStatueOptions, "pose" | "attribute" | "headgear">[] = [
  { pose: "draped", attribute: "patera" }, { pose: "armed", attribute: "spear", headgear: "helmet" }, { pose: "orator", attribute: "none" },
  { pose: "standing", attribute: "none" }, { pose: "draped", attribute: "globe", headgear: "diadem" }, { pose: "standing", attribute: "sceptre" }, { pose: "orator", attribute: "scroll" },
];

/** The arches with a figure, 156 as the building's museum counts them: all but the four of the second storey over the gates,
 *  where the chariots and gables of the porches stand. That these are the empty ones is inferred. */
export const STATUE_PLACES: readonly { readonly bay: number; readonly sill: number }[] = STOREYS.slice(1)
  .flatMap(({ sill }) => Array.from({ length: BAYS }, (_, bay) => ({ bay, sill }))).filter(({ bay, sill }) => bay % 20 !== 0 || sill !== STOREYS[1]!.sill);

/** Draws them all; `near` figures have limbs and folds, the others are the plain bodies that all far figures of the city are. */
export function drawColosseumStatues(m: CitySolids, site: ColosseumSite, near: boolean): void {
  STATUE_PLACES.forEach(({ bay, sill }, i) => {
    const [x, y, z] = site.at(bay, INSIDE, sill), [nx, nz] = site.outward(bay), yaw = Math.atan2(nz, nx), figure = FIGURES[(i * 3 + Math.floor(i / 78)) % FIGURES.length]!;
    const top = statuePedestal(m, [x, z], y, yaw, 1.5, 1.3, BLOCK, PLINTH);
    if (near) standingStatue(m, { at: [x, z], y: top, yaw, heightM: FIGURE, body: MARBLE, drapery: CLOTH, ...figure });
    else drawFar(m, [x, top, z], yaw);
  });
}

function drawFar(m: CitySolids, [x, y, z]: readonly [number, number, number], yaw: number): void {
  const k = FIGURE / 2.2, c = Math.cos(yaw), s = Math.sin(yaw), box = m.box.bind(m);
  standingStatueFar({ ...m, box: (bx, by, bz, w, h, d, paint, turn = 0) => { box(x + (bx * c - bz * s) * k, y + by * k, z + (bx * s + bz * c) * k, w * k, h * k, d * k, paint, turn + yaw); } } as CitySolids, MARBLE, CLOTH, PLINTH);
}
