import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, drawnBack, drawnCushion, fixtureSheet, placeRollingChair, rollingChair, robotSeatedBack, robotSeatHeight, useKitDetail } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { robotHardware } from "../layout/index.ts";

test("a rolling office chair reads its cushion and backrest from the chair as drawn, and swings clear of the desk", async () => {
  await preloadInteriorKit();
  const prior = useKitDetail("near");
  try {
    const k = .7093023255813954, at = [0, .14, -.73 * k] as const, scale = [k, k, k] as const;
    const cushion = drawnCushion("office-chair", [...at], Math.PI / 2, scale), seat = fixtureSheet("office-chair").contacts.seat![1]!;
    assert.ok(Math.abs(cushion - at[1] - seat * k) < .02 * k, "the cushion as drawn is near the sheet's seat: " + cushion);
    const back = drawnBack("office-chair", [...at], Math.PI / 2, scale);
    assert.ok(back > .1 * k && back < fixtureSheet("office-chair").size[2]! * k / 2, "the backrest face is behind the column: " + back);
    const chair = rollingChair("office-chair", [...at], Math.PI / 2, scale, 1);
    // Rolled out, its widest reach turns clear of where its front met the desk.
    const [w = 0, , d = 0] = fixtureSheet("office-chair").size;
    assert.ok(chair.out + d * k / 2 >= Math.hypot(w, d) * k / 2, "swings clear");
    assert.ok(chair.travel[0] < chair.cushion && chair.cushion < chair.travel[1]);
  } finally { useKitDetail(prior); }
});

test("a seated robot's back reaches no further behind where it sits than robotSeatedBack, up to a chair back's height", async () => {
  await preloadBodyModels(["robot", "robot-far"]);
  const points = detailedRobotParts(robotHardware("spindle-003"), "seated", undefined, false, {}, true).flatMap((mesh) => mesh.faces.flatMap((f) => f.points));
  const rear = -Math.min(...points.filter(([, y = 0]) => y >= robotSeatHeight && y <= robotSeatHeight + .45).map(([x = 0]) => x));
  assert.ok(rear <= robotSeatedBack && rear > robotSeatedBack - .01, "rear " + rear);
  assert.equal(Math.min(...points.filter(([x = 0, y = 0]) => y > .2 && x < .05 && x > -.25).map(([, y = 0]) => y)).toFixed(3), robotSeatHeight.toFixed(3));
});

test("a rolling chair's lift raises its seat, back and arms as drawn and stretches only its column", async () => {
  await preloadInteriorKit();
  const prior = useKitDetail("near");
  try {
    const k = .7093023255813954, chair = rollingChair("office-chair", [0, .14, 0], Math.PI / 2, [k, k, k], 1);
    const points = (height: number) => {
      const sink = citySolids();
      placeRollingChair(sink, { ...chair, height }, 0, 1);
      return sink.faces.flatMap((face) => face.points);
    };
    const drawn = points(chair.cushion);
    for (const height of chair.travel) {
      const lifted = points(height), by = height - chair.cushion;
      assert.equal(lifted.length, drawn.length);
      lifted.forEach((p, i) => {
        const q = drawn[i]!, y = (q[1]! - .14) / k;
        assert.ok(Math.abs(p[0]! - q[0]!) < 1e-12 && Math.abs(p[2]! - q[2]!) < 1e-12, "no point moves sideways");
        // The base stays on the floor and everything from the seat up rises together, unchanged in shape.
        if (y <= .1) assert.ok(Math.abs(p[1]! - q[1]!) < 1e-12, "the base stays");
        if (y >= .38) assert.ok(Math.abs(p[1]! - q[1]! - by) < 1e-12, "the seat rises rigidly");
      });
      const sink = citySolids();
      placeRollingChair(sink, { ...chair, height }, 0, 1);
      const cushion = Math.max(...sink.faces.flatMap((f) => f.points).filter((p) => Math.abs(p[0]!) < .25 * k && Math.abs(p[2]!) < .21 * k && p[1]! < .14 + .6 * k + by).map((p) => p[1]!));
      assert.ok(Math.abs(cushion - .14 - height) < .02 * k, "the cushion rides at the height set: " + (cushion - .14) + " for " + height);
    }
  } finally { useKitDetail(prior); }
});
