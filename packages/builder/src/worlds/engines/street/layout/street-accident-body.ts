import type { CarBody } from "../../../shared/layout/index.ts";

// The compact and delivery bodies match the two deformable shells, including their wheelbases.
const HATCH: CarBody = { half: .8125, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
const VAN: CarBody = { half: .99, nose: 2.6, tail: -2.6, mass: 2300, axles: [1.64, -1.57], track: 1.68 };

/** The body of a road vehicle in a crash, the same in every look. */
export function roadCarBody(mode: "car" | "van" | "taxi"): CarBody {
  return mode === "van" ? VAN : HATCH;
}
