import type { LiveLooks, WorkSteps } from "../../core/index.ts";
import { robotEnamel, robotHardware, type Point } from "../layout/index.ts";
import { lookModel, lookPose, lookWhole, restingSize } from "./body-look-models.ts";
import { materialRgb } from "./city-mesh.ts";
import { withinBuildBudget, type BuildBudget } from "./look-kit.ts";
import type { SeatedRider } from "./robot-body-render.ts";
import { seatedRobotMesh } from "./robot-stand-in.ts";
import { vehicleSeatWorld, type VehicleSeat } from "./vehicle-interiors.ts";

// A cold bus can need many different clothes and faces. Keep the completed
// passengers and retry only the unfinished one, reusing its cached parts.
export function* seatRiders(occupants: string[], seats: readonly VehicleSeat[], at: Point, turn: readonly [number, number],
  scale: number, heading: number, looks: LiveLooks | undefined, budget?: BuildBudget & { ms: number }): WorkSteps<SeatedRider[]> {
  const riders: SeatedRider[] = [];
  for (let i = 0; i < Math.min(occupants.length, seats.length); i++) {
    const id = occupants[i]!, seat = seats[i]!, hardware = robotHardware(id);
    const build = () => looks && lookModel(looks(id), id, lookPose(seat.posture), false, undefined, looks.profile?.(id)) || null;
    let look = budget ? withinBuildBudget(budget, build) : build();
    while (budget && look === undefined) {
      yield;
      budget.built = false;
      budget.until = performance.now() + budget.ms;
      look = withinBuildBudget(budget, build);
    }
    riders.push({ id, hardware, posture: seat.posture, idle: true, heading,
      at: vehicleSeatWorld(at, turn, scale, seat), scale: look ? restingSize(look, scale * seat.scale) : scale * seat.scale,
      ink: look?.ink ?? materialRgb(robotEnamel(hardware)), fallbackMesh: look ? lookWhole(look) : seatedRobotMesh(hardware), ...(look && { look }) });
  }
  return riders;
}
