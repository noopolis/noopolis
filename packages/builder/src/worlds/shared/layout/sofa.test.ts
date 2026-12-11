import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "./city-solids.ts";
import { sofa } from "./sofa.ts";

test("each cushion holds one sitter across compact, full-size and sideways sofas", () => {
  for (const width of [1.2, 2, 2.86]) for (const heading of [0, Math.PI / 2, Math.PI]) {
    const mesh = citySolids(), top = .54;
    const seats = sofa(mesh, 3, -2, width, top, heading);
    const cushions = mesh.faces.filter(face => face.points.every(p => Math.abs(p[1]! - top) < 1e-8));
    assert.equal(cushions.length, 2);
    assert.equal(seats.length, cushions.length);
    for (const seat of seats) {
      assert.equal(seat.heading, heading);
      const c = Math.cos(heading), s = Math.sin(heading);
      const pad = cushions.find(face => {
        const offsets = face.points.map(p => [p[0]! - seat.at[0], p[2]! - seat.at[2]] as const);
        return Math.abs(offsets.reduce((sum, p) => sum + p[0], 0)) < 1e-8 &&
          Math.abs(offsets.reduce((sum, p) => sum + p[1], 0)) < 1e-8;
      });
      assert.ok(pad, "hips sit at the centre of an actual cushion");
      assert.ok(pad.points.every(p => {
        const dx = p[0]! - seat.at[0], dz = p[2]! - seat.at[2];
        return Math.abs(dx * s - dz * c) >= .18 && Math.abs(dx * c + dz * s) >= .14;
      }), "the cushion supports the hip width and depth");
    }
    assert.ok(Math.hypot(seats[0]!.at[0] - seats[1]!.at[0], seats[0]!.at[2] - seats[1]!.at[2]) > .36);
  }
});
