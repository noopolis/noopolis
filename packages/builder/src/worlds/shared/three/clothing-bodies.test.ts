// The clothes of every committed character: skin goes only where cloth lies over it, sleeves that cover the arm stay as
// authored, a rebuilt sleeve lies close to the arm, and everyone who wears a body shares one fitted geometry.
import { Mesh, Vector3, type Object3D } from "three";
import { beforeAll, expect, it } from "vitest";
import { preloadBodyModels } from "./body-models.ts";
import { armFaces, beforeAndAfter, cornersOf, everyBody, everyPose, facesOf, joints, meshes, rebuilt, wearerOf, type Body } from "./clothing-bodies-test-support.ts";
import { rayCaster, type Tri } from "./person-glb-raycast.ts";

let bodies: Body[] = [];
beforeAll(async () => {
  await preloadBodyModels(["far", "people-mid", "people-near"]);
  bodies = await everyBody();
});

/** Outer radius of a mesh around the arm, in 24 directions, `along` metres past the elbow (negative: above it). */
function around(corners: Vector3[], faces: Tri[], at: Map<string, Vector3>, side: string, along: number, metre = 1): number[] {
  const shoulder = at.get("upperarm" + side)!, elbow = at.get("lowerarm" + side)!, wrist = at.get("wrist" + side)!;
  const axis = (along < 0 ? elbow.clone().sub(shoulder) : wrist.clone().sub(elbow)).normalize(), from = elbow.clone().addScaledVector(axis, along * metre);
  const e1 = new Vector3(0, 0, 1).cross(axis).normalize(), e2 = axis.clone().cross(e1), cast = rayCaster(corners, faces);
  return Array.from({ length: 24 }, (_, k) => {
    const th = (k / 24) * Math.PI * 2;
    let far = 0;
    cast(from, e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th)), .13 * metre, (d) => { far = Math.max(far, d / metre); });
    return far;
  });
}
const mean = (list: number[]): number => list.reduce((a, b) => a + b, 0) / list.length;

it("checks the characters folder, with and without each jacket", () => {
  expect(bodies.length).toBeGreaterThanOrEqual(15);
  expect(Object.keys(everyPose)).toHaveLength(14);
});

it("removes skin only where cloth lies over it", async () => {
  const bare: string[] = [];
  for (const body of bodies) {
    const [before, after] = await beforeAndAfter(body), skin = before.get("Exposed")!, corners = cornersOf(skin);
    const kept = new Set(facesOf(after.get("Exposed")!).map(String)), cloth = [...after.values()].filter((m) => /^(top|jacket|trousers|shoes)$/.test(m.name)).map((m) => rayCaster(cornersOf(m), facesOf(m)));
    let open = 0;
    for (const face of facesOf(skin)) {
      if (kept.has(String(face))) continue;
      const [a, b, c] = face.map((i) => corners[i]!) as [Vector3, Vector3, Vector3];
      const out = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), middle = a.clone().add(b).add(c).divideScalar(3).addScaledVector(out, -.02);
      let covered = false;
      for (const cast of cloth) cast(middle, out, .14, () => { covered = true; });
      if (!covered) open++;
    }
    if (open) bare.push(`${body.label}: ${open}`);
  }
  expect(bare).toEqual([]);
});

it("leaves sleeves that cover the arm as authored and joins rebuilt ones close to the arm", async () => {
  const faults: string[] = [];
  let torn = 0;
  for (const body of bodies) {
    const [before, after] = await beforeAndAfter(body);
    for (const name of ["top", "jacket"]) {
      const old = before.get(name), now = after.get(name);
      if (!old || !now) continue;
      const at = joints(now), corners = cornersOf(now), skin = before.get("Exposed")!, skinCorners = cornersOf(skin);
      for (const side of ["L", "R"]) {
        const faces = armFaces(now, side);
        if (!rebuilt(old, now)) {
          if (faces.some((face) => face.some((i) => i >= old.geometry.getAttribute("position").count))) faults.push(`${body.label} ${name} ${side}: a ring on a whole sleeve`);
          if (faces.length !== armFaces(old, side).length) faults.push(`${body.label} ${name} ${side}: ${faces.length} faces`);
          continue;
        }
        torn++;
        const length = at.get("lowerarm" + side)!.distanceTo(at.get("wrist" + side)!);
        for (const part of [.7, .8, .9]) {
          const sleeve = around(corners, faces, at, side, length * part), limb = around(skinCorners, armFaces(skin, side), at, side, length * part);
          const ratio = mean(sleeve) / mean(limb);
          if (sleeve.some((r) => r === 0) || ratio > 1.3) faults.push(`${body.label} ${side} at ${part}: ${ratio.toFixed(2)} times the arm, ${sleeve.filter((r) => r === 0).length} open`);
        }
      }
    }
  }
  expect(faults).toEqual([]);
  expect(torn).toBe(8);
});

it("lets the skin of the wrist run on inside the cuff, all round", async () => {
  const gaps: string[] = [];
  let cuffs = 0;
  for (const body of bodies) {
    const [before, after] = await beforeAndAfter(body), at = joints(after.get("Exposed")!);
    const rays = (worn: typeof after, name: RegExp) => [...worn.values()].filter((m) => name.test(m.name)).map((m) => rayCaster(cornersOf(m), facesOf(m)));
    const cloth = rays(after, /^(top|jacket)$/), authored = rays(before, /^Exposed$/), skin = rays(after, /^Exposed$/);
    for (const side of ["L", "R"]) {
      const elbow = at.get("lowerarm" + side)!, axis = at.get("wrist" + side)!.clone().sub(elbow), length = axis.length();
      const e1 = new Vector3(0, 0, 1).cross(axis.normalize()).normalize(), e2 = axis.clone().cross(e1);
      let bare = 0, sleeve = 0;
      for (let k = 0; k < 48; k++) {
        const th = (k / 48) * Math.PI * 2, out = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
        const meets = (casts: typeof cloth, along: number): boolean => {
          let hit = false;
          for (const cast of casts) cast(elbow.clone().addScaledVector(axis, along), out, .1, () => { hit = true; });
          return hit;
        };
        let end = length + .06;
        while (end > length / 2 && !meets(cloth, end)) end -= .001;
        if (end <= length / 2) continue;
        sleeve = 1;
        if ([0, .002, .004].some((inside) => meets(authored, end - inside) && !meets(skin, end - inside))) bare++;
      }
      cuffs += sleeve;
      if (bare) gaps.push(`${body.label} ${side}: ${bare} of 48`);
    }
  }
  expect(gaps).toEqual([]);
  expect(cuffs).toBe(28);
});

it("never shows the back of the cloth that the collar pulls under its band", async () => {
  const turned: string[] = [];
  let pulled = 0;
  for (const body of bodies) {
    const [before, after] = await beforeAndAfter(body);
    // Under a jacket the shirt is pressed flat as well, out of sight.
    if (after.has("jacket")) continue;
    const old = before.get("top")!, now = after.get("top")!;
    const from = cornersOf(old), to = cornersOf(now), facing = (at: Vector3[], [a, b, c]: Tri): Vector3 => at[b]!.clone().sub(at[a]!).cross(at[c]!.clone().sub(at[a]!));
    const authored = new Map(facesOf(old).map((face) => [face.toSorted((a, b) => a - b).join(), face]));
    const wrong = facesOf(now).filter((face) => {
      const was = authored.get(face.toSorted((a, b) => a - b).join());
      if (!was || !face.some((i) => from[i]!.distanceTo(to[i]!) > 1e-4)) return false;
      pulled++;
      return facing(from, was).dot(facing(to, face)) < 0;
    });
    if (wrong.length) turned.push(`${body.label}: ${wrong.length}`);
  }
  expect(turned).toEqual([]);
  expect(pulled).toBeGreaterThan(100);
});

it("shares one fitted geometry between everyone who wears a body, and lets go of it with the layer", async () => {
  for (const body of bodies) {
    const { layer, pose } = await wearerOf(body), geometry = (holder: Object3D): Map<string, unknown> => {
      const found = new Map<string, unknown>();
      holder.traverse((node) => { if (node instanceof Mesh) found.set(node.name, node.geometry); });
      return found;
    };
    const first = pose("stand", "one"), one = geometry(first), two = geometry(pose("desk", "two"));
    expect(one.size).toBeGreaterThan(5);
    for (const [name, shared] of one) expect(two.get(name) === shared, `${body.label} ${name}`).toBe(true);
    let released = 0;
    first.traverseVisible((node) => { if (node instanceof Mesh) node.geometry.addEventListener("dispose", () => { released++; }); });
    const drawn = [...meshes(first).keys()].length;
    layer.dispose();
    expect(released, body.label).toBeGreaterThanOrEqual(drawn);
  }
});
