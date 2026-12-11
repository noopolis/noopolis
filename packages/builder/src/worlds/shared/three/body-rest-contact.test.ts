import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { speechAt, type SpeechPose } from "../../core/index.ts";
import { bone, citySolids, scaleRest, skinPoint, trafficPoint, type Point } from "../layout/index.ts";
import { sofa } from "../layout/sofa.ts";
import { preloadBodyModels } from "./body-models.ts";
import { lookModel } from "./body-look-models.ts";
import { restingPose } from "./body-rest-acting.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { trafficInstances } from "./traffic-models.ts";

beforeAll(async () => preloadBodyModels(["people-mid", "people-near"]));

const line = { agent: "mara", text: "¿Tomamos un café en el balcón?", since: 500, until: 4100 };
const seats = sofa(citySolids(), 0, 0, 2, .58, 0);
const place = seats.find((s) => s.rest?.armrest === -1)!.rest!;

test("the skinned hips, shirt, thighs and arms stay outside the sofa sheet through conversation", () => {
  const scale = 1.65;
  const rest = scaleRest(place, 1 / scale), front = rest.front!, back = rest.back!, arm = rest.arm!;
  const model = lookModel("person", "mara", "seated")!;
  for (const parts of [model.near, model.close]) {
    const skin = parts[0]!.skin!, seat = skin.rest.seat;
    const surfaces = parts.filter((part) => part.skin?.weights).map((mesh) =>
      ({ mesh, points: [...new Set(mesh.faces.flatMap((f) => f.points))] }));
    for (const t of [0, 6, 6.7, 7.3, 8.6, 10.1, 23, 66, 131, 295, 430, 604, 987]) {
      const voices = new Map<string, SpeechPose>();
      if (t >= 6.5 && t < 10.1) voices.set("mara", speechAt(line, (t - 6) * 1000));
      const { pose } = restingPose(skin, "mara", rest, t, { id: "julian", gap: .85, side: 1 }, id => voices.has(id), false, voices)!;
      let contact = Infinity;
      for (const { mesh, points } of surfaces) for (const point of points) {
        const [x, y, z] = trafficPoint(point, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, mesh, pose });
        if (x < front - 1e-6) {
          contact = Math.min(contact, y - seat);
          assert.ok(y >= seat - 1e-6, "seat penetration at " + t);
          if (z < -arm - 1e-6) assert.ok(y >= seat + rest.armTop! - 1e-6, "arm penetration at " + t);
        }
        if (y < seat + rest.backTop! - 1e-6) assert.ok(x >= -back - 1e-6, "back penetration at " + t);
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
