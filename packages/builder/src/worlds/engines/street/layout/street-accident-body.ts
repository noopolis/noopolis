import { roadVehicleSize, type CarBody } from "../../../shared/layout/index.ts";

const MASS = { car: 1350, taxi: 1500, van: 2300 } as const;
const HATCH: CarBody = { half: .8125, nose: 1.94, tail: -1.95, mass: 1040, axles: [1.13, -1.38], track: 1.37 };
const bodies = new Map<string, CarBody>();
/** The body of a road vehicle in a crash, the same in every look. */
export function roadCarBody(mode: "car" | "van" | "taxi"): CarBody {
  if (mode !== "van") return HATCH;
  const { length, width } = roadVehicleSize(mode), known = bodies.get(mode) ?? { half: width / 2, nose: length / 2, tail: -length / 2, mass: MASS[mode], axles: [length * .29, length * -.31] as const, track: width * .84 };
  bodies.set(mode, known);
  return known;
}
