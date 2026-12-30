import { smooth } from "../../core/index.ts";
import { linenFrame, restPose, type LinenState, type Triple } from "../layout/index.ts";
import { mattressTop } from "./flat-furniture.ts";
import { withHands } from "./flat-hands.ts";
import { hamper } from "./linen-cover.ts";
import { lerp } from "./linen-geometry.ts";
import type { TrafficItem } from "./scene-input.ts";

// The hands pull the hem towards the pillows, or carry the bundle over the rim of the basket.
export function tendBed(item: TrafficItem, state: LinenState, seconds: number, metre?: number): TrafficItem {
  const { keeper } = state.plan, { width, point, unit } = linenFrame(keeper);
  const half = width / 2, edge = keeper.cover.edge, t = state.progress, take = state.stage === "stripping";
  const drop = take ? smooth(.7, .97, state.gather) : 0;
  const [bx, bz] = hamper(state, half);
  const fold = Math.sin(t * Math.PI), pat = take ? 0 : smooth(.79, .99, t);
  const facing = keeper.heading - edge * Math.PI / 2, yaw = facing + edge * drop * 1.12;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at: Triple = [item.at[0]!, item.at[1]!, item.at[2]!];
  if (metre && edge) {
    // Follow the moving fold along the bed instead of reaching across the footboard.
    const along = take ? .72 : .85 - .35 * t - .2 * pat;
    const foot = point(edge * (half + .26), -keeper.cover.height / unit, along);
    at[0] = foot[0];
    at[2] = foot[2];
  }
  const pose = restPose(item.character?.rest ?? item.mesh.skin!.rest);
  const lower = (take ? 1 - fold * .5 : 1 - fold * .35) * (1 - .25 * drop);
  pose.pelvis[0] = -.49 * lower;
  pose.chest[0] = -.62 * lower;
  pose.head[0] = -.21;
  pose.root[1] = -.018 * lower;
  const goals = [-1, 1].map((side): Triple => {
    const brush = .022 * Math.sin(2.4 * seconds + side * .6);
    const depth = take ? .72 : .85 - .35 * t - .2 * pat + brush;
    const spread = side * lerp(.13, .065, state.gather);
    const x = edge ? lerp(edge * (half - .104 - .065 * pat), bx, drop) : keeper.cover.offset / unit - spread;
    const z = edge ? lerp(depth, bz, drop) - edge * spread : lerp(1.69, bz, drop);
    const y = state.gather ? lerp(.155 + .102 * Math.sin(Math.PI * state.gather), .018, drop)
      : .057 + .103 * fold + pat * (.056 + brush);
    // The hem rises in room metres. A gathered bundle follows the basket in bed coordinates.
    const height = metre && !state.gather ? y * metre / unit : y;
    const [wx, wy, wz] = point(x, height, z), dx = wx - at[0]!, dz = wz - at[2]!;
    const lift = metre ? mattressTop * metre - keeper.cover.height : 0;
    return [(dx * c + dz * s) / item.scale, (wy + lift - at[1]!) / item.scale, (dz * c - dx * s) / item.scale];
  });
  return withHands({ ...item, at, turn: [c, s] }, pose, goals);
}
