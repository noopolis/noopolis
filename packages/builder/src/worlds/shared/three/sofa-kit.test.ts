import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, fixtureContact, fixtureSheet, sofa, useKitDetail, type Point3 } from "../layout/index.ts";
import { preloadInteriorKit } from "./interior-kit-files.ts";

test("the loaded sofa fits the same hips, shins, back and arms in a narrow flat and in Almagro", async () => {
  const cases = [[1.52, .52, .21], [2.86, .72, 2.65711472]] as const;
  const before = cases.map(([width, top, heading]) => sofa(citySolids(), 2, 1, width, top, heading));
  await preloadInteriorKit();
  for (const detail of ["far", "near"] as const) {
    const prior = useKitDetail(detail);
    try {
      for (const [k, [width, top, heading]] of cases.entries()) {
        const mesh = citySolids(), spots = sofa(mesh, 2, 1, width, top, heading);
        assert.deepEqual(spots, before[k]);
        const close = (a: number, b: number, tolerance = .001) => assert.ok(Math.abs(a - b) < tolerance, a + " vs " + b);
        const sheet = fixtureSheet("sofa-seat");
        close(sheet.seatDepth!, .47);
        for (const [index, spot] of spots.entries()) {
          const arm = mesh.fixtures[index * 2]!, seat = mesh.fixtures[index * 2 + 1]!;
          const contact = (key: string) => fixtureContact("sofa-seat", key, seat.at as Point3, heading, seat.scale)!;
          const [x, y, z] = spot.at;
          const forward = (p: readonly number[]) => (p[0]! - x) * Math.cos(heading) + (p[2]! - z) * Math.sin(heading);
          const across = (p: readonly number[]) => (p[0]! - x) * Math.sin(heading) - (p[2]! - z) * Math.cos(heading);
          spot.at.forEach((value, i) => close(contact("seat")[i]!, value));
          close(contact("backTop")[1] - y, spot.rest!.backTop!);
          const room = .7, at = seat.at.map(value => value * room) as [number, number, number];
          const projected = fixtureContact("sofa-seat", "backTop", at, heading, seat.scale.map(value => value * room))!;
          close(projected[1], room * (y + .49));
          close(forward(contact("front")), spot.rest!.front!);
          close(forward(contact("back")), -spot.rest!.back!);
          close(fixtureContact("sofa-arm", "armrest", arm.at as Point3, heading, arm.scale)![1] - y, spot.rest!.armTop!);
          const first = index * (sheet[detail] + fixtureSheet("sofa-arm")[detail]) + fixtureSheet("sofa-arm")[detail];
          const faces = mesh.faces.slice(first, first + sheet[detail]);
          const points = faces.flatMap(f => f.points);
          close(Math.max(...points.map(p => p[1]!)), y + .49);
          close(Math.max(...points.map(forward)), .23, .005);
          close(Math.max(...points.filter(p => p[1]! > y + .08).map(forward)), -.24, .005);
          if (detail === "near") {
            assert.ok(faces.every(f => f.shade?.length === 3));
            const center = points.filter(p => Math.abs(across(p)) < .001 && Math.abs(forward(p)) < .01);
            close(Math.max(...center.map(p => p[1]!)), y);
            assert.ok(points.some(p => p[1]! > y + .009 && forward(p) > .05));
          }
        }
      }
    } finally { useKitDetail(prior); }
  }
});
