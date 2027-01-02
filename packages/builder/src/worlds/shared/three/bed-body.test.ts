// What a couple asleep shows of itself: no leg, shoe or hand of their own bodies comes through the blanket.
import { beforeAll, expect, it } from "vitest";
import { SkinnedMesh } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { bedMotion, rigTargets, skinPoint, type BedCover } from "../layout/index.ts";
import type { BodyPart } from "./body-parts.ts";
import { cityMesh } from "./city-mesh.ts";
import { drawnPositions, standingSkin, untexturedCharacter } from "./custom-layer-fit-test-support.ts";
import type { PersonCharacter } from "./person-glb.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { showLegs } from "./person-glb-tuck.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

const couple = [["mara", -1], ["julian", 1]] as const, wide = .357, step = .03, belowHem = -.11;
const cover = (side: number): BedCover => ({ id: "pair", width: 1.5, length: 1.81, height: .31, offset: side * wide, edge: side });
const bodies = new Map<string, PersonCharacter>();
beforeAll(async () => {
  for (const [id] of couple) { bodies.set(id, await untexturedCharacter(`almagro-${id}.glb`)); await standingSkin(id); }
}, 60000);

function asleep(minute: number, exit = 0): BodyPart[] {
  const camera = { w: 800, h: 800, scale: 215, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  const poses = couple.map(([id, side]) => ({ id, mode: "walk", posture: "sleeping", at: [0, 0, wide * side], bed: bedMotion(cover(side), id, minute, exit) }));
  const looks = Object.assign(() => "person" as const, { character: (id: string) => id });
  return robotBodyFrame(camera, Object.assign(cityMesh(), { looks }), null, trafficInstances(poses, "modern", {}, undefined, () => "person"),
    Infinity, null, { tick: 2 }).traffic as BodyPart[];
}
const cell = (x: number, z: number): string => Math.round(x / step) + "," + Math.round(z / step);
const placed = ({ at, turn: [c = 1, s = 0], scale }: BodyPart, [x, y, z]: readonly number[]): [number, number, number] =>
  [at[0]! + scale * (c * x! - s * z!), at[1]! + scale * y!, at[2]! + scale * (s * x! + c * z!)];

/** Which joints' skin stands over the cloth, and how far. */
function through(parts: readonly BodyPart[], id: string): Record<string, number> {
  const sheet = parts.find(p => p.id === "duvet/pair")!, top = new Map<string, number>(), out: Record<string, number> = {};
  for (const point of sheet.mesh.faces.flatMap(f => f.points)) {
    const [x, y, z] = placed(sheet, skinPoint(point, ...sheet.mesh.skin!.weights!.get(point)!, sheet.pose!)), at = cell(x, z);
    top.set(at, Math.max(top.get(at) ?? -Infinity, y));
  }
  const part = parts.find(p => p.id === id && p.character)!, draw = part.character!, body = clone(bodies.get(id)!.scene), rig = personRig(body);
  const size = draw.legs / rig.legLength;
  poseRig(rig, rigTargets(draw.rest, draw.pose), 1 / size);
  showLegs(rig, draw.legsShown);
  body.updateMatrixWorld(true);
  body.traverse(node => {
    if (!(node instanceof SkinnedMesh)) return;
    const points = drawnPositions(node), joints = node.geometry.getAttribute("skinIndex"), weights = node.geometry.getAttribute("skinWeight");
    for (let i = 0; i < points.length / 3; i++) {
      const [x, y, z] = placed(part, [points[i * 3 + 2]! * size, points[i * 3 + 1]! * size, -points[i * 3]! * size]), cloth = top.get(cell(x, z));
      if (cloth === undefined || x > belowHem || y < cloth + .005) continue;
      const most = [0, 1, 2, 3].reduce((a, b) => weights.getComponent(i, b) > weights.getComponent(i, a) ? b : a);
      const name = node.skeleton.bones[joints.getComponent(i, most)]!.name.replace(/[\d.]+.*$|[LR]$/, "");
      out[name] = Math.max(out[name] ?? 0, y - cloth);
    }
  });
  return out;
}

it("keeps the legs, shoes and hands of a couple asleep from coming through the blanket", () => {
  for (const minute of [1420, 60, 155, 250, 400]) for (const [id] of couple) {
    const shown = through(asleep(minute), id);
    for (const joint of ["thigh", "shin", "foot", "toe", "finger", "wrist", "twist"]) expect.soft(shown[joint], `${id} ${joint} at ${minute}`).toBeUndefined();
  }
}, 60000);

it("gives the legs back once the blanket is turned down", () => {
  const shown = (exit: number): (number | undefined)[] => asleep(400, exit).flatMap(p => p.character ? [p.character.legsShown] : []);
  expect(new Set(shown(0))).toEqual(new Set([0]));
  expect(new Set(shown(.3))).toEqual(new Set([1]));
});
