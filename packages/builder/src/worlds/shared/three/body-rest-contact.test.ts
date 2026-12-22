import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { speechAt, type SpeechPose } from "../../core/index.ts";
import { bone, citySolids, fixtureSheet, scaleRest, skinPoint, sofa, trafficPoint, type Point } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";
import type { CityMesh } from "./city-mesh.ts";
import { restingPose } from "./body-rest-acting.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

beforeAll(async () => preloadBodyModels(["people-mid", "people-near"]));

const line = { agent: "mara", text: "¿Tomamos un café en el balcón?", since: 500, until: 4100 };
const seats = sofa(citySolids(), 0, 0, 2.86, .72, 0);
const place = seats.find((s) => s.rest?.armrest === -1)!.rest!;

test("the couple settles with open palms on separate thighs", () => {
  for (const id of ["mara", "julian"]) {
    const model = lookModel("person", id, "seated")!;
    const side: -1 | 1 = id === "mara" ? 1 : -1;
    const mate = { id: id === "mara" ? "julian" : "mara", gap: .85, side } as const;
    const rest = scaleRest(seats.find((s) => s.rest?.armrest === -side)!.rest!, 1 / model.scale);
    // A skirt hides the thighs it covers: measure the same person's in trousers.
    const [body, arms] = model.close, skin = body!.skin!, legs = lookModel("person", id, "seated", false, { top: "shirt", legs: "trousers" })!.close[2];
    const { pose } = restingPose(skin, id, rest, 6, mate, () => false, false)!;
    for (const sign of [-1, 1]) {
      const wrist = bone.hand[sign < 0 ? 0 : 1]!;
      const surface = (mesh: CityMesh, joint: number): Point[] => {
        const points = [...new Set(mesh.faces.flatMap(face => face.points))];
        return points.filter(point => mesh.skin!.weights!.get(point)![0] === joint).map(point =>
          trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh, pose }));
      };
      const palm = surface(arms!, wrist), thigh = surface(legs!, bone.thigh[sign < 0 ? 0 : 1]!);
      assert.ok(palm.every(p => p[2]! * sign >= .002), id + " fingers cross");
      const facing = palm.filter(p => p[0]! > .12 && p[0]! < .19);
      const top = thigh.filter(p => p[0]! > .12 && p[0]! < .19);
      const gap = Math.min(...facing.map(p => p[1]!)) - Math.max(...top.map(p => p[1]!));
      assert.ok(gap > -.01 && gap < .016, id + " palm clearance " + gap);
    }
  }
});

test("the skinned hips, shirt, thighs and arms stay outside the sofa sheet through conversation", () => {
  const model = lookModel("person", "mara", "seated")!;
  const sheet = fixtureSheet("sofa-seat");
  assert.ok(Math.abs(place.front! + place.back! - sheet.seatDepth!) < 1e-6);
  assert.ok(Math.abs(place.back! - .24) < 1e-6);
  for (const scale of [model.scale, 1.65]) for (const parts of [model.near, model.close]) {
    const rest = scaleRest(place, 1 / scale), front = rest.front!, back = rest.back!, arm = rest.arm!;
    const skin = parts[0]!.skin!, seat = skin.rest.seat;
    const surfaces = parts.filter((part) => part.skin?.weights).map((mesh) =>
      ({ mesh, points: [...new Set(mesh.faces.flatMap((f) => f.points))] }));
    for (const t of [0, 6, 6.7, 7.3, 8.6, 10.1, 23, 66, 131, 295, 430, 604, 987]) {
      const voices = new Map<string, SpeechPose>();
      if (t >= 6.5 && t < 10.1) voices.set("mara", speechAt(line, (t - 6) * 1000));
      const { pose } = restingPose(skin, "mara", rest, t, { id: "julian", gap: .85, side: 1 }, id => voices.has(id), false, voices)!;
      let contact = Infinity;
      const check = (x: number, y: number, z: number): void => {
        if (x < front - 1e-6) {
          contact = Math.min(contact, y - seat);
          // kit_sofa.py lifts the cushion away from the contact at its centre, up to 15 mm at the welt.
          const across = z * sheet.size[0]! / (2 * arm);
          const rise = .015 * (1 - Math.exp(-((across / .208) ** 2 + (x * scale / .16) ** 2)));
          assert.ok(y >= seat + rise / scale - 1e-6, "seat penetration at " + t);
          if (z < -arm - 1e-6) assert.ok(y >= seat + rest.armTop! - 1e-6, "arm penetration at " + t);
        }
        if (y < seat + rest.backTop! - 1e-6) assert.ok(x >= -back - 1e-6, "back penetration at " + t);
      };
      for (const { mesh, points } of surfaces) {
        const vertices = new Map<Point, Point>();
        for (const point of points) {
          const result = trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh, pose });
          check(result[0]!, result[1]!, result[2]!);
          vertices.set(point, result);
        }
        // Two corners can clear opposite faces of a cushion while the edge cuts through the corner.
        for (const { points } of mesh.faces) for (let i = 0; i < points.length; i++) {
          const a = vertices.get(points[i]!)!, b = vertices.get(points[(i + 1) % points.length]!)!;
          if ((a[0]! < front) === (b[0]! < front)) continue;
          const t = (front - a[0]!) / (b[0]! - a[0]!);
          const height = a[1]! + t * (b[1]! - a[1]!);
          assert.ok(height >= seat + .015 / scale - 1e-6, "edge cuts seat at the welt");
        }
      }
      assert.ok(contact < .025, "hips floating by " + contact + " at " + t);
    }
  }
});

test("the line drives a smooth hand gesture while the jaw cycles, even with the simulation tick held", () => {
  const [sitter] = trafficInstances([{ id: "mara", mode: "walk", at: [0, 0, 0], moving: false, posture: "seated", rest: place }],
    "modern", {}, undefined, () => "person");
  assert.ok(sitter);
  const camera = { w: 800, h: 800, scale: 400, down: [0, -1, 0] as const, project: () => ({ x: 400, y: 400, depth: 0 }) };
  let previous: Point | undefined, peak = 0, opens = 0, wasOpen = false;
  for (let frame = 0; frame < 300; frame++) {
    const ms = frame * 1000 / 60, speech = new Map<string, SpeechPose>();
    if (ms >= line.since && ms < line.until) speech.set("mara", speechAt(line, ms));
    const motion = { idle: 6, tick: 2, speech, face: () => frame % 2 && speech.size ? "talking" : "neutral" };
    const parts = robotBodyFrame(camera, sitter.mesh, null, [sitter], Infinity, null, motion).traffic!;
    const part = parts[0]!, skin = part.mesh.skin!, pose = "pose" in part && part.pose;
    assert.ok(pose && skin);
    const wrist = bone.hand[1]!, hand = skinPoint(skin.rest.joints[wrist]!, wrist, wrist, pose);
    if (previous) peak = Math.max(peak, Math.hypot(...hand.map((v, k) => v - previous![k]!)));
    previous = hand;
    const dist = Math.hypot(...[3, 7, 11].map((k) => pose[bone.head * 12 + k]! - pose[bone.jaw * 12 + k]!));
    if (!speech.size) assert.ok(dist < 1e-6);
    if (dist > .002 && !wasOpen) opens++;
    wasOpen = dist > .002;
  }
  assert.ok(peak > .0005 && peak < .007, "largest wrist step " + peak);
  assert.ok(opens >= 8 && opens < 18, "jaw cycles " + opens);
});

test("the stock person look keeps forearms and hands above a tall office desktop", () => {
  const deskRest = { kind: "desk" as const, floor: .65, top: .39, front: .25 };
  for (const id of ["klaxon", "morgue"]) {
    const model = lookModel("person", id, "seated")!;
    const rest = scaleRest(deskRest, 1 / model.scale);
    const [body, arms] = model.near, skin = body!.skin!;
    const topY = skin.rest.seat + rest.top!, frontX = rest.front!;
    const armPoints = [...new Set(arms!.faces.flatMap((f) => f.points))];
    for (const t of [0, 5, 15, 35, 60, 95]) {
      const { pose } = restingPose(skin, id, rest, t, undefined, () => false, false)!;
      for (const point of armPoints) {
        const p = trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh: arms!, pose });
        if (p[0]! > frontX + .02) assert.ok(p[1]! >= topY - 1e-3, `${id} arm below tall desktop at t=${t}: ${p[1]!} < ${topY}`);
      }
    }
  }
});
