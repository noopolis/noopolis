import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { bone, skinPoint, trafficPoint, type Point } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { loadedBodyModels, preloadBodyModels } from "./body-models.ts";
import { restingPose } from "./body-rest-acting.ts";
import type { CityMesh } from "./city-mesh.ts";
import { authoredPerson } from "./look-authored-person.ts";
import { frameOf, personOf, type Physique } from "./look-person-traits.ts";

const levels = ["people-mid", "people-near"] as const;
beforeAll(async () => preloadBodyModels(levels));

test("leg surfaces close at the ankle, knee and inner thigh with no internal caps", () => {
  for (const level of levels) for (const cut of ["figure", "figure-full", "legs"]) {
    const models = loadedBodyModels(level)!.meshes, edges = new Map<string, number>();
    for (const name of cut === "legs" ? [cut] : [cut, "legs-heels"]) {
      const { indices, positions, fields, partOf, parts } = models.get(name)!;
      // Weld only corners that still coincide when the bones move.
      const key = (i: number): string => positions.slice(i * 3, i * 3 + 3).join() + "/" + fields.slice(i * 4 + 1, i * 4 + 4).join();
      for (let i = 0; i < indices.length; i++) {
        const a = indices[i]!, b = indices[i % 3 === 2 ? i - 2 : i + 1]!;
        const y = positions[a * 3 + 1]!, next = positions[b * 3 + 1]!;
        // The laces are open cords laid on top of the closed shoe.
        if (Math.max(y, next) > .6 || parts[partOf[a]!] === "lace") continue;
        const edge = [key(a), key(b)].sort().join("|");
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      }
    }
    assert.ok(edges.size > 200);
    for (const [edge, count] of edges) assert.equal(count, 2, level + " " + edge);
    const dressed = cut === "legs";
    const parts = dressed ? ["woman", "arms", "legs"] : [cut, "arms-bare", "legs-heels"];
    const triangles = parts.reduce((n, name) => n + models.get(name)!.indices.length / 3, 0);
    const limit = dressed ? [840, 10284] : [1260, 9888];
    assert.ok(triangles <= limit[level === "people-mid" ? 0 : 1]!);
  }
});

test("a seated phone user's arms clear both thighs throughout the idle motion", () => {
  for (const id of ["win.12953.2.1", "win.11584.2.0", "win.11174.5.0"]) {
    const outfit = { set: "#17151a", glow: false, shoes: "#141215", lips: "#a8283a", full: true };
    const model = lookModel("person", id, "seated", false, { top: "bra", legs: "briefs", outfit },
      { presents: "woman", years: 31, picks: {}, key: "window;" + id })!;
    for (const [body, arms, legs] of [model.near, model.close]) for (const time of [0, 3, 6, 12]) {
      const { pose } = restingPose(body!.skin, id, { kind: "chair", act: "scroll" }, time, undefined, () => false, false)!;
      const heights = (mesh: CityMesh): number[] => [...new Set(mesh.faces.flatMap(face => face.points))].map((point: Point) =>
        trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh, pose })[1]!);
      const gap = Math.min(...heights(arms!)) - Math.max(...heights(legs!));
      assert.ok(gap > 0, id + " arm clearance " + gap);
    }
  }
});

test("the five adult builds vary hip and chest proportions at both distances", () => {
  for (const presents of ["woman", "man"] as const) {
    const samples = new Map<Physique, string>();
    for (let i = 0; i < 128; i++) {
      const id = "build-" + i;
      samples.set(personOf(id, false).physique, id);
    }
    assert.equal(samples.size, 5);
    for (const level of ["near", "close"] as const) {
      const ratio = (shape: Physique): number => {
        const profile = { presents, years: 35, picks: { topCut: "fitted" as const }, key: presents };
        const torso = lookModel("person", samples.get(shape)!, "standing", false, undefined, profile)![level][0]!;
        const points = torso.faces.flatMap(face => face.points);
        const width = (y: number): number => Math.max(...points.filter(p => Math.abs(p[1]! - y) < .012).map(p => p[2]!));
        return width(.513) / width(.711);
      };
      assert.ok(ratio("curvy") > ratio("average") * 1.05);
      assert.ok(ratio("broad") < ratio("average") * .94);
      assert.equal(new Set([...samples.keys()].map(ratio)).size, 5);
    }
  }
});

test("the hanging wrist stays beside the hip when leaning against a jamb", () => {
  for (const id of ["win.11577.0.0", "win.11174.5.0"]) {
    const skin = lookModel("person", id)!.close[0]!.skin!;
    const { pose } = restingPose(skin, id, { kind: "stand", act: "lean" }, 6, undefined, () => false, false)!;
    const across = (joint: number): number => skinPoint(skin.rest.joints[joint]!, joint, joint, pose)[2];
    const hip = across(bone.pelvis);
    for (const hand of bone.hand) assert.ok(Math.abs(across(hand) - hip) > skin.measures.legZ * 2);
  }
});

test("the two scarf tails stay outside each fitted chest", () => {
  for (const physique of ["slim", "average", "broad", "curvy", "heavy"] as const) {
    for (const presents of ["woman", "man"] as const) for (const close of [false, true]) {
      const person = personOf("scarf", false, { presents, years: 40, key: "scarf", picks: { topCut: "fitted" } });
      Object.assign(person, { physique, scarf: true, bag: "none", tray: undefined, cane: false });
      const { parts } = authoredPerson(person, frameOf(person.build, person.age, presents), "standing", 1, close, undefined)!;
      const chest = (mesh: CityMesh): number[] => mesh.faces.flatMap(face => face.points)
        .filter(p => p[1]! > .658 && p[1]! < .738).map(p => p[0]!);
      const shirt = chest(parts[0]!), scarf = chest(parts.at(-1)!);
      assert.ok(shirt.length && scarf.length);
      assert.ok(Math.min(...scarf) > Math.max(...shirt), physique + " " + presents + " " + close);
    }
  }
});

test("the pelvis, knee and shoulder slope follow the standing proportions on both kits", () => {
  const outfit = { set: "#17151a", glow: false, shoes: "#141215", lips: "#a8283a", full: false };
  const model = lookModel("person", "win.11584.2.0", "standing", false, { top: "bra", legs: "briefs", outfit },
    { presents: "woman", years: 31, picks: {}, key: "shoulder" })!;
  for (const [body, arms, legs, head] of [model.near, model.close]) {
    const points = (part: CityMesh): Point[] => part.faces.flatMap(f => f.points);
    const crown = Math.max(...points(head!).map(p => p[1]!));
    const { joints } = body!.skin!.rest;
    assert.ok(joints[bone.pelvis]![1] > .50 * crown);
    assert.ok(joints[bone.shin[0]!]![1] > .27 * crown);
    const shoulder = Math.max(...points(arms!).map(p => p[1]!));
    const neck = points(body!).filter(p => p[1]! > shoulder + .02 && p[1]! < shoulder + .05);
    assert.ok(neck.length && Math.max(...neck.map(p => Math.abs(p[2]!))) < .078);
    const width = (y: number): number => {
      const z = points(legs!).filter(p => p[2]! > 0 && Math.abs(y - p[1]!) < .012).map(p => p[2]!);
      assert.ok(z.length);
      return Math.max(...z) - Math.min(...z);
    };
    assert.ok(width(.208) > 1.5 * width(.077), "the calf must taper into the ankle");
  }
});
