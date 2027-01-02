// Worktop coordinates are the kit's: right, up from the counter, towards the cook.
// The same positions drive the utensils and the two arm chains.
import { Euler, Quaternion, Vector3 } from "three";
import type { ToolHold } from "./flat-holds.ts";
import { smooth } from "../../core/index.ts";
import { restPose, rigTargets, skinMatrices, solvePose, type BodyPose, type PlacedFixture, type RestTag, type Triple } from "../layout/index.ts";
import type { TrafficItem } from "./scene-input.ts";

// In cooker units, this gives a 34 mm diameter on the cutting board.
export const carrotRadius = .012, carrotHeight = .017 + carrotRadius;

export type Utensil = "knife" | "pan" | "spoon" | "board" | "plate" | "sponge" | "dish" | "soap" | "pump" | "towel" | "serving";
export interface Placement { name: Utensil; at: Triple; tilt?: number; roll?: number; yaw?: number }
interface Hands {
  at: Triple;
  left: Triple;
  right: Triple;
  tools: Placement[];
  washing?: { pump: number; towel: number };
  holds?: readonly [ToolHold, ToolHold];
  act: "cut" | "stir" | "lift" | "serve" | "soap" | "rub" | "rinse" | "dry" | "scrub";
}
const move = (a: Triple, b: Triple, k: number): Triple =>
  [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const pulse = (t: number, a: number, b: number, c: number, d: number) => smooth(a, b, t) - smooth(c, d, t);

export function rotation(p: Placement): Quaternion {
  return new Quaternion().setFromEuler(new Euler(p.tilt, p.yaw, p.roll, "XZY"));
}

export function cooking(seconds: number, taller = true): Hands {
  const t = seconds % 28;
  const change = pulse(t, 6, 8, 26, 28);
  const lift = pulse(t, 17, 18.6, 23.8, 25.8), pour = pulse(t, 19, 20.5, 22.8, 24);
  const board: Triple = [-.584, 0, .158], plate: Triple = [-.36, 0, .14];
  const pan: Placement = { name: "pan", at: [-.14 - .067 * lift, .004 + .16 * lift, .13 - .0134 * lift],
    yaw: taller ? -.78 + .107 * lift : -.78 + .118 * lift, roll: .52 * pour };
  const handle = new Vector3(0, .056, .186).applyQuaternion(rotation(pan)).add(new Vector3(...pan.at)).toArray();
  const dip = .021 * (1 + Math.sin(t * Math.PI * 3)) * (1 - smooth(5.5, 6, t) + smooth(27.5, 28, t));
  const knife: Placement = { name: "knife", at: [-.564, .051 + dip, .243] };
  // The spoon turns about its bowl, tracing a small circle in the pan. Rest it across the rim before letting go.
  const stirring = pulse(t, 8, 9.3, 24.7, 26);
  const upright = stirring * (1 - lift), radius = .022 * upright;
  const roll = -1.51 + .791 * stirring + .369 * upright + .319 * pour;
  const spoon: Placement = { name: "spoon", roll, yaw: .35 * upright, at: [
    pan.at[0] - .05 + .066 * stirring + radius * Math.sin(t * 3.6) - .135 * Math.sin(roll) - .0872 * pour,
    pan.at[1] + .055 + .044 * upright + .135 * Math.cos(roll) - .042 * pour,
    pan.at[2] + .046 - (taller ? .046 : .019) * upright + radius * Math.cos(t * 3.6) + .0019 * lift] };
  const tools: Placement[] = [{ name: "board", at: board }, { name: "plate", at: plate }, pan, knife, spoon];
  if (t >= 21 && t < 27) tools.push({ name: "serving", at: [-.36, .016, .14] });
  const carrot: Triple = [board[0] - .037, board[1] + carrotHeight, board[2]];
  const right: Triple = change === 1 ? [...spoon.at] : move(knife.at, spoon.at, change), left = move(carrot, handle, change);
  const arc = change === 1 ? 0 : .11 * Math.sin(change * Math.PI);
  right[1] += arc; left[1] += arc;
  const support: ToolHold = change < .5
    ? { name: "carrot", turn: new Quaternion(), weight: 1 - smooth(0, .3, change) }
    : { name: "pan", turn: rotation(pan), weight: smooth(.7, 1, change) };
  const tool = change < .5 ? knife : spoon;
  const other = { name: change < .5 ? "knife" : "spoon", turn: rotation(tool), weight: smooth(.24, .5, Math.abs(.5 - change)) } as const;
  const at: Triple = taller
    ? [-.62 + .353 * change - .135 * lift, 0, .574 - .049 * change + .049 * lift]
    : [-.622 + .407 * change - .091 * lift, 0, .58 - .042 * change + .041 * lift];
  return { act: change < .5 ? "cut" : pour > .45 ? "serve" : lift > .06 ? "lift" : "stir",
    at, left, right, tools, holds: [support, other] };
}

export function dishCentre(seconds: number): Triple {
  const phase = seconds % 18 * 2;
  return [.031 * Math.sin(phase), .042 + .024 * Math.cos(phase), .025];
}

export function washing(seconds: number, dishes: boolean): Hands {
  const t = seconds % 18, rub = Math.sin(t * 8.5);
  if (dishes) {
    const centre = dishCentre(t), [x, y] = centre;
    const sponge: Triple = [x + .024 + .042 * rub, y + .048, .03 + .03 * Math.cos(t * 6)];
    return { act: "scrub", at: [0, 0, .455], left: [x - .093, y + .025, .073],
      right: [sponge[0], sponge[1] + .022, sponge[2]], tools: [
        { name: "dish", at: centre, roll: -.25 }, { name: "sponge", at: sponge }] };
  }
  const soap = pulse(t, 0, .7, 2.0, 2.55), tap = pulse(t, 2.25, 2.75, 3.2, 3.65), dry = pulse(t, 12, 13.16, 16.9, 18);
  const pressure = .016 * soap * Math.max(0, Math.sin(t * 5));
  const hand: Triple = [0, .031, -.039];
  const left = move(move([-.004, .022, hand[2] + .012 * rub], [-.10, .043, -.053], soap), [.156, .055, .086 + .015 * rub], dry);
  const washRight = move(move([.004, .041, hand[2] - .012 * rub], [-.142, .111 - pressure, -.045], soap), [0, .122, -.133], tap);
  const right = move(washRight, [.196, .081, .09], dry);
  const tools: Placement[] = [{ name: "soap", at: [-.163, .004, -.048] },
    // Swing the free end away from the porcelain before lifting the fold to the palms.
    { name: "towel", at: [.263 - .067 * smooth(.49, 1, dry), -.053 + .122 * dry, .079], roll: .92 * smooth(.05, .69, dry) + .043 * dry * rub },
    { name: "pump", at: [-.163, .004 - pressure, -.048] }];
  return { washing: { pump: soap, towel: dry }, act: soap > .4 ? "soap" : dry > .4 ? "dry" : t < 9 ? "rub" : "rinse", at: [0, 0, .41], left, right, tools };
}

export function taskAt(rest?: RestTag): PlacedFixture["name"] | undefined {
  if (rest?.kind === "stove") return "cooker-60";
  if (rest?.act === "wash") return "sink-60";
  if (rest?.act === "freshen") return "basin";
}

export function worktop(f: PlacedFixture) {
  const unit = f.scale[0]! / (f.name === "basin" ? .75 : 1);
  const a = f.heading - Math.PI, c = Math.cos(a), s = Math.sin(a);
  const y = f.at[1]! + (f.name === "basin" ? .86 : .9) * f.scale[1]!;
  const point = ([x, h, z]: Triple): Triple => [f.at[0]! - (s * x + c * z) * unit, y + h * unit, f.at[2]! + (c * x - s * z) * unit];
  return { unit, point, c, s, height: y - f.at[1]! };
}

export function atCounter(item: TrafficItem, fixture: PlacedFixture, hands: Hands): TrafficItem {
  const draw = item.character!, top = worktop(fixture), ratio = top.unit / item.scale;
  const [x] = hands.at;
  const basin = fixture.name === "basin";
  const offset = fixture.name === "cooker-60" ? x : (hands.left[0] + hands.right[0]) * .5;
  const front = basin ? .287 : fixture.name === "sink-60" ? .442 : hands.at[2];
  const pose = restPose(draw.rest), base = top.point([offset, 0, front]);
  base[1] = fixture.at[1]!;
  pose.pelvis[0] = -.08;
  pose.chest[0] = -.06;
  pose.head[0] = -.28;
  const goals = [hands.left, hands.right].map(([x, h, z]): Triple =>
    [(front - z) * ratio, top.height / item.scale + h * ratio, (x - offset) * ratio]);
  const result = withHands({ ...item, at: base, turn: [top.c, top.s] }, pose, goals);
  if (hands.holds) Object.assign(result.character!, { holds: hands.holds });
  else if (hands.washing || hands.act === "scrub") {
    // The existing hand goals steer the body. Align each grip to the moving
    // object in the same frame without disturbing that stance.
    const hold = (handKey: string, name: Utensil, goal: Triple, weight: number): ToolHold => {
      const tool = hands.tools.find(part => part.name === name)!;
      const origin = new Vector3(...tool.at).sub(new Vector3(...goal)).multiplyScalar(ratio).toArray();
      return { handKey, turn: rotation(tool), weight, origin };
    };
    const wash = hands.washing;
    const holds: [ToolHold, ToolHold] = wash ? [
      hold("towelLeft", "towel", hands.left, wash.towel),
      wash.pump ? hold("pump", "pump", hands.right, wash.pump) : hold("towelRight", "towel", hands.right, wash.towel),
    ] : [hold("dishLeft", "dish", hands.left, 1), hold("sponge", "sponge", hands.right, 1)];
    Object.assign(result.character!, { holds });
  }
  if ((hands.act === "rub" || hands.act === "rinse") && hands.right[1] < .07) result.character!.targets!.palms = [[0, 1, 0], [0, -1, 0]];
  return result;
}

export function withHands(item: TrafficItem, pose: BodyPose, goals: readonly Triple[]): TrafficItem {
  const draw = item.character;
  const rest = draw?.rest ?? item.mesh.skin!.rest;
  for (const i of [0, 1] as const) {
    const side = i ? 1 : -1, [x, y, z] = goals[i]!;
    pose.hands[i] = { at: [x - .058, y + .039, z + .025 * side], pole: [-.45, -.85, side * .9] };
  }
  const skin = skinMatrices(rest, solvePose(rest, pose));
  if (!draw) return { ...item, pose: skin };
  const targets = rigTargets(rest, skin);
  for (const i of [0, 1] as const) {
    const arm = targets.arms[i], goal = goals[i]!;
    arm.end = [...pose.hands[i]!.at];
    arm.tip = move(arm.end, goal, 1.37);
  }
  return { ...item, pose: skin, character: { ...draw, pose: skin, targets, held: [true, true] } };
}
