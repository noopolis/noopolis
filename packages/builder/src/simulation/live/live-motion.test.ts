import assert from "node:assert/strict";
import { test } from "vitest";
import { frameTransition } from "./live-motion.ts";
import type { FrameVehicle, LiveFrame } from "./live-types.ts";

const frame = (tick: number, vehicles: FrameVehicle[]): LiveFrame => ({ tick, loop: 0, agents: [], vehicles });
// How far a heading turns off the track's axis (along x), whichever way round the body faces.
const offAxis = (heading: number): number => Math.abs(Math.sin(heading));

test("a train reversing at the end of its line stays on the track's axis instead of spinning", () => {
  const arriving = { id: "line-s3/2", mode: "train", service: "line-s3", at: [-786, 4.5, -312, 3.1] };
  const sample = frameTransition(frame(29, [arriving]), frame(30, [{ ...arriving, at: [-819, 4.5, -309, -0.15],
    trail: [[-786, 4.5, -312, 3.1], [-803, 4.5, -310, 3.12], [-819, 4.5, -309, -0.15]] }]));
  assert.ok(sample);
  for (const amount of [0.55, 0.7, 0.85, 0.95]) {
    const heading = sample(amount).vehicles?.[0]?.at?.[3] ?? NaN;
    assert.ok(offAxis(heading) < 0.2, `heading ${heading.toFixed(2)} at ${amount} turns the train across its track`);
  }
});

test("a train whose recorded heading turns about as it pulls in keeps lying along its track", () => {
  // The recording turns the heading round over the last samples while the train still runs straight along x.
  // It then stops and the recording turns the heading on round where it stands.
  const trail = [3.05, 3.6, 4.2, 4.8, 5.4, 5.8, 6.0, 6.13].map((heading, i) => [-790 - Math.min(i, 5) * 6, 4.5, -312, heading]);
  const arriving = { id: "line-s3/2", mode: "train", service: "line-s3", at: trail[0]! };
  const sample = frameTransition(frame(29, [arriving]), frame(30, [{ ...arriving, at: trail.at(-1)!, trail }]));
  assert.ok(sample);
  for (let amount = 0.05; amount < 1; amount += 0.05) {
    const heading = sample(amount).vehicles?.[0]?.at?.[3] ?? NaN;
    assert.ok(offAxis(heading) < 0.05, `heading ${heading.toFixed(2)} at ${amount.toFixed(2)} turns the train across its track`);
  }
});

test("a bus turning about still turns through its heading", () => {
  const bus = { id: "line-bus/1", mode: "bus", service: "line-bus", at: [0, 0, 0, 0] };
  const sample = frameTransition(frame(1, [bus]), frame(2, [{ ...bus, at: [0, 0, 0, Math.PI - 0.1],
    trail: [[0, 0, 0, 0], [0, 0, 0, Math.PI - 0.1]] }]));
  assert.ok(Math.abs((sample?.(0.5).vehicles?.[0]?.at?.[3] ?? 0) - (Math.PI - 0.1) / 2) < 1e-9);
});
