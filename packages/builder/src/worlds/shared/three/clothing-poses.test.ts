// Every committed character in every pose the live world gives people: nobody can look through a neck, and a rebuilt
// sleeve joins the authored one without a step.
import { Line3, Mesh, PerspectiveCamera, SkinnedMesh, Vector3, type BufferAttribute, type Object3D } from "three";
import { beforeAll, expect, it } from "vitest";
import { MODEL_PER_METRE } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { armFaces, asAuthored, beforeAndAfter, cornersOf, everyBody, everyPose, joints, meshes, rebuilt, wearerOf } from "./clothing-bodies-test-support.ts";
import { extractGlbIdSources, renderIdPass, type IdTriSource } from "./clothing-id-pass-test-support.ts";

beforeAll(() => preloadBodyModels(["far", "people-mid", "people-near"]));

/** The head, hair and shoes hang on bones as plain meshes; as drawn, they close the top of the neck. */
function worn(holder: Object3D): IdTriSource[] {
  const found: IdTriSource[] = [];
  holder.traverseVisible((node) => {
    if (!(node instanceof Mesh) || node instanceof SkinnedMesh || !node.geometry.index) return;
    const at: BufferAttribute = node.geometry.getAttribute("position").clone().applyMatrix4(node.matrixWorld);
    found.push({ positions: Float32Array.from({ length: at.count * 3 }, (_, i) => at.getComponent(Math.floor(i / 3), i % 3)), indices: node.geometry.index.array as Uint16Array, partId: 1, doubleSided: true });
  });
  return found;
}

/** Pixels around the neck where a visitor looks through the person: only the inside of a surface is there. */
function throughNeck(holder: Object3D): number {
  const neck = joints([...meshes(holder).values()][0]!).get("neck01")!, size = 160, reach = .13 * MODEL_PER_METRE;
  const near = [...extractGlbIdSources(holder), ...worn(holder)].map(({ positions, indices, doubleSided }): IdTriSource => {
    const close = (i: number): boolean => Math.hypot(positions[i * 3]! - neck.x, positions[i * 3 + 1]! - neck.y, positions[i * 3 + 2]! - neck.z) < reach * 5;
    const kept: number[] = [];
    for (let t = 0; t < indices.length; t += 3) if (close(indices[t]!) || close(indices[t + 1]!) || close(indices[t + 2]!)) kept.push(indices[t]!, indices[t + 1]!, indices[t + 2]!);
    return { positions, indices: Uint32Array.from(kept), partId: 1, doubleSided };
  });
  const either = near.map((source) => ({ ...source, doubleSided: true }));
  let seen = 0;
  for (let d = 0; d < 8; d++) {
    const yaw = (d * Math.PI) / 4, lift = d % 2 ? .5 : .1, camera = new PerspectiveCamera(24, 1, .001, 50), away = reach / Math.tan(.2094);
    camera.position.set(neck.x + Math.sin(yaw) * Math.cos(lift) * away, neck.y + Math.sin(lift) * away, neck.z + Math.cos(yaw) * Math.cos(lift) * away);
    camera.lookAt(neck); camera.updateMatrixWorld(true);
    const front = renderIdPass(near, camera, size, { withRgba: true }).rgba!, any = renderIdPass(either, camera, size, { withRgba: true }).rgba!;
    for (let p = 0; p < size * size; p++) if (front[p * 4] === 18 && any[p * 4] !== 18) seen++;
  }
  return seen;
}

it("opens no new gap at a neck and leaves no step at a rebuilt elbow, in every pose", async () => {
  const faults = new Set<string>();
  for (const body of await everyBody()) {
    const { layer, pose } = await wearerOf(body), [before, after] = await beforeAndAfter(body);
    const torn = rebuilt(before.get("top")!, after.get("top")!), count = before.get("top")!.geometry.getAttribute("position").count;
    for (const name of Object.keys(everyPose)) {
      const holder = pose(name), through = throughNeck(holder), authored = asAuthored(holder, before, () => throughNeck(holder));
      if (through > authored + 8) faults.add(`${body.label} ${name}: ${through} px through the neck, ${authored} as authored`);
      if (!torn) continue;
      // Where the new forearm meets the cut sleeve, every open edge must lie on its partner however the arm bends.
      const top = meshes(holder).get("top")!, corners = cornersOf(top), uses = new Map<string, { n: number; middle: Vector3; edge: Line3; fresh: boolean }>();
      const at = joints(top), elbows = ["L", "R"].map((side) => at.get("lowerarm" + side)!), fore = elbows[0]!.distanceTo(at.get("wristL")!);
      for (const face of [...armFaces(top, "L"), ...armFaces(top, "R")]) for (let e = 0; e < 3; e++) {
        const a = face[e]!, b = face[(e + 1) % 3]!, id = a < b ? `${a}|${b}` : `${b}|${a}`, middle = corners[a]!.clone().lerp(corners[b]!, .5);
        const use = uses.get(id) ?? { n: 0, middle, edge: new Line3(corners[a], corners[b]), fresh: Math.min(a, b) >= count };
        use.n++; uses.set(id, use);
      }
      const open = [...uses.values()].filter((use) => use.n === 1 && elbows.some((elbow) => elbow.distanceTo(use.middle) < fore * .4));
      const gap = (use: { middle: Vector3 }): number => Math.min(...open.filter((other) => other !== use).map((other) => other.edge.closestPointToPoint(use.middle, true, new Vector3()).distanceTo(use.middle)));
      const step = Math.max(0, ...open.filter((use) => use.fresh).map(gap));
      if (step > .003 * MODEL_PER_METRE) faults.add(`${body.label} ${name}: a step of ${(step / MODEL_PER_METRE * 1000).toFixed(1)} mm at the elbow`);
    }
    layer.dispose();
  }
  expect([...faults]).toEqual([]);
}, 300000);
