import { expect, it } from "vitest";
import { MODEL_PER_METRE as unit, RigKind } from "../../layout/index.ts";
import type { BodyTraffic } from "../body-parts.ts";
import { vehicleParts } from "../traffic-rig.ts";
import { loadVehicleFile, vehicleAsset } from "../vehicle-assets.ts";
import type { Figure } from "./frame.ts";
import { pedals, requestRoadster, waitingForBike } from "./pedals.ts";

import { loadRoadster } from "./roadster.ts";

it("keeps the same roadster across eight metres and turns its cranks under level pedals", async () => {
  await loadVehicleFile("omafiets-near");
  const mesh = vehicleAsset({ name: "omafiets", unit, section: "body" }, true)!.body;
  function draw(distance: number, step = 0, glow = 0, low = false, id = "cycle.34") {
    const rider: Figure = { id, unit, act: low ? "ridelow" : "ride", stride: unit * 4.6 * step / 12,
      x: low ? -.13 : -.2, y: (low ? .658 : .74) - .45 * unit, z: 0, ahead: 1, across: 0, room: 0 };
    const bike: BodyTraffic = { at: [0, 0, 0], mesh, scale: 1, turn: [1, 0], ink: [], step: 0 }, parts: BodyTraffic[] = [];
    pedals(bike, rider, parts, [distance * unit, 0, 0], glow);
    return { bike, parts, rider };
  }
  const stock = draw(30);
  expect(waitingForBike()).toBe(true);
  expect(draw(7.9).bike.mesh).toBe(stock.bike.mesh);
  await requestRoadster();
  expect(waitingForBike()).toBe(false);
  // Sunlight lifts the enamel. Keep a majority of black frames and mute the dark greens and blues.
  const colours = Array.from({ length: 512 }, (_, i) => draw(8, 0, 0, false, "cycle." + i).bike.ink!);
  expect(colours.filter(rgb => Math.max(...rgb) <= .09).length).toBeGreaterThan(colours.length / 2);
  expect(colours.filter(rgb => Math.max(...rgb) - Math.min(...rgb) > .07).length).toBeLessThan(colours.length / 10);
  const far = draw(30);
  expect(far.bike.mesh).not.toBe(stock.bike.mesh);
  expect(far.bike.ink).toEqual(stock.bike.ink);
  expect(draw(8.1).bike.mesh).toBe(draw(7.9).bike.mesh);
  expect(draw(8.1).rider.act).toBe("upright");
  expect(draw(15, 0, 0, true).rider.act).toBe("uprightlow");
  for (const low of [false, true]) for (let step = 0; step < 12; step++) {
    const { bike, parts, rider } = draw(4, step, 0, low);
    expect(bike.mesh).not.toBe(far.bike.mesh);
    expect(bike.ink).toEqual(far.bike.ink);
    const wheels = vehicleParts(bike.mesh!)!.wheels;
    expect(wheels).toHaveLength(2);
    for (const wheel of wheels) expect(wheel.spec.y).toBeCloseTo(wheel.spec.radius, 3);
    const [arms, left, right] = parts.slice(-3);
    expect(arms!.rig![2]).toBe(RigKind.wheel);
    expect(arms!.mesh!.triangleIndices!.length).toBeGreaterThan(300);
    expect(arms!.at[0]).toBeCloseTo(rider.x + .159 * unit, 4);
    for (const [part, sign] of [[left!, 1], [right!, -1]] as const) {
      expect(part.rig![2]).toBe(RigKind.body);
      expect(part.at[0]! / unit).toBeCloseTo(rider.x / unit + .159 + sign * .17 * Math.sin(step * Math.PI / 6), 4);
      expect(part.at[1]! / unit).toBeCloseTo(.32 + sign * .17 * Math.cos(step * Math.PI / 6), 4);
      const points = part.mesh!.vertices.filter((_, i) => i % 6 === 2);
      expect((Math.min(...points) + Math.max(...points)) / 2).toBeCloseTo(0, 2);
    }
  }
  expect(draw(4, 0, 1).parts.length).toBe(draw(4).parts.length + 1);
  expect(draw(9, 0, 1).bike.mesh).toBe(draw(4).bike.mesh);
  const counts = [3, 15, 30].map(distance => {
    const { bike, parts } = draw(distance);
    const wheels = vehicleParts(bike.mesh!)!.wheels;
    const frame = bike.mesh!;
    const meshes = [frame, ...wheels.map(w => w.mesh), ...parts.map(p => p.mesh!)];
    expect(bike.ink).toEqual(far.bike.ink);
    for (const { spec, mesh: rim } of wheels) {
      expect(spec.radius / unit).toBeCloseTo(.355, 4);
      const points = rim.vertices;
      let outer = 0, dull = 0, bright = 0;
      for (let i = 0; i < points.length; i += 6) {
        const r = points[i + 3]!, blue = points[i + 5]!;
        if (Math.hypot(points[i]!, points[i + 1]!) / unit > .33) {
          expect(Math.max(r, points[i + 4]!, blue)).toBeLessThan(.11);
          outer++;
        }
        if (blue < -4.5) {
          if (r < .21) dull++;
          if (r > .28) bright++;
        }
      }
      expect(Math.min(outer, dull, bright)).toBeGreaterThan(0);
    }
    return meshes.reduce((n, mesh) => n + mesh.triangleIndices!.length / 3, 0);
  });
  expect(counts[0]).toBeLessThan(26000);
  expect(counts[1]).toBeLessThan(4500);
  expect(counts[2]).toBeLessThan(2000);
});

it("keeps the front lamp, rear lamp and rack reflector rigid at every size, with red own-glow on the rear lamp only", async () => {
  const make = await loadRoadster();
  const heights = [1.05, .95, .90]; // covers all three roadster sizes (.74, .67, .658)
  const boxOf = (verts: readonly number[], pick: (x: number, y: number, z: number, r: number, g: number, b: number) => boolean) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity, count = 0;
    let minB = Infinity, maxB = -Infinity;
    for (let i = 0; i < verts.length; i += 6) {
      const x = verts[i]! / unit, y = verts[i + 1]! / unit, z = verts[i + 2]! / unit;
      const r = verts[i + 3]!, g = verts[i + 4]!, b = verts[i + 5]!;
      if (!pick(x, y, z, r, g, b)) continue;
      count++;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
      minB = Math.min(minB, b); maxB = Math.max(maxB, b);
    }
    return { count, minX, maxX, minY, maxY, minZ, maxZ, dx: maxX - minX, dy: maxY - minY, dz: maxZ - minZ, minB, maxB };
  };
  for (const level of [0, 1, 2]) {
    const refs = heights.map(h => {
      const v = make(h, level).frame.vertices;
      const frontGlass = boxOf(v, (_x, _y, _z, r, g, b) => r > .95 && g > .9 && b < -1.5 && b > -2.5);
      const frontRim = boxOf(v, (x, y, z, r, g, b) => x > .32 && y > .90 && y < 1.05 && Math.abs(z) < .06 && r > .09 && r < .12 && g > .09 && b > .09);
      const rearLamp = boxOf(v, (x, y, _z, r, g) => x < -.9 && y < .65 && r > .8 && g < .1);
      const rackReflector = boxOf(v, (x, y, _z, r, g) => x < -.8 && y > .65 && r > .8 && g < .1);
      expect(frontGlass.count, `level ${level} h ${h} glass`).toBeGreaterThan(0);
      expect(frontGlass.dy, `level ${level} h ${h} glass height`).toBeGreaterThanOrEqual(.07);
      expect(frontGlass.dy, `level ${level} h ${h} glass height`).toBeLessThanOrEqual(.10);
      expect(frontGlass.dz, `level ${level} h ${h} glass width`).toBeGreaterThanOrEqual(.07);
      expect(frontGlass.dz, `level ${level} h ${h} glass width`).toBeLessThanOrEqual(.10);
      expect(frontGlass.dx, `level ${level} h ${h} glass depth`).toBeLessThan(.055);
      expect(frontGlass.minX, `level ${level} h ${h} in front of head tube`).toBeGreaterThan(.30);
      expect(frontGlass.maxY, `level ${level} h ${h} upright`).toBeLessThan(1.005);
      expect(frontRim.count, `level ${level} h ${h} rim`).toBeGreaterThan(0);
      expect(frontRim.dy, `level ${level} h ${h} rim height`).toBeLessThanOrEqual(.105);
      expect(rearLamp.count, `level ${level} h ${h} rear lamp`).toBeGreaterThan(0);
      expect(rearLamp.maxB, `level ${level} h ${h} rear lamp ownGlow`).toBeLessThan(-2.5);
      expect(rearLamp.minB, `level ${level} h ${h} rear lamp not coat`).toBeGreaterThan(-4.5);
      expect(rackReflector.count, `level ${level} h ${h} rack reflector`).toBeGreaterThan(0);
      expect(rackReflector.minB, `level ${level} h ${h} rack reflector passive`).toBeGreaterThanOrEqual(0);
      return { frontGlass, frontRim, rearLamp, rackReflector };
    });
    for (const part of ["frontGlass", "frontRim", "rearLamp", "rackReflector"] as const) {
      for (let i = 1; i < refs.length; i++) {
        expect(refs[i]![part], `level ${level} ${part} rigid across sizes`).toEqual(refs[0]![part]);
      }
    }
  }
});

it("draws a rider's bicycle past forty metres as one light mesh of the same size, lamps and paint", async () => {
  const make = await loadRoadster();
  await requestRoadster();
  const reach = (points: readonly { readonly v: readonly number[]; readonly x: number; readonly y: number }[]) => [0, 1, 2].flatMap((axis) => {
    const all = points.flatMap(({ v, x, y }) => v.filter((_, i) => i % 6 === axis).map((n) => n + [x, y, 0][axis]!));
    return [Math.min(...all) / unit, Math.max(...all) / unit];
  });
  for (const height of [1.05, .95, .90]) {
    const near = make(height, 2), far = make(height, 3);
    const wheels = vehicleParts(near.frame)!.wheels.map(({ mesh, spec }) => ({ v: mesh.vertices, x: spec.x, y: spec.y }));
    const seen = reach([{ v: near.frame.vertices, x: 0, y: 0 }, ...wheels]), light = reach([{ v: far.frame.vertices, x: 0, y: 0 }]);
    light.forEach((n, i) => expect(Math.abs(n - seen[i]!), `side ${i} at ${height}`).toBeLessThan(.045));
    expect(far.frame.triangleIndices!.length / 3).toBeLessThan(450);
    const small = make(height, 4).frame;
    reach([{ v: small.vertices, x: 0, y: 0 }]).forEach((n, i) => expect(Math.abs(n - light[i]!), `small side ${i} at ${height}`).toBeLessThan(.045));
    expect(small.triangleIndices!.length / 3).toBeLessThan(100);
    for (const level of [0, 1, 2]) {
      const bike = make(height, level), rest = [...vehicleParts(bike.frame)!.wheels.map(({ mesh }) => mesh), bike.turning!.cranks, ...bike.turning!.pedals];
      expect(bike.frame.shade, "the light one casts its shadow").toBe(far.frame);
      expect(rest.map(({ shade }) => shade)).toEqual(rest.map(() => null));
    }
    const inks = (v: readonly number[], k: number) => v.filter((_, i) => i % 6 === k);
    for (const { vertices } of [far.frame, small]) {
      expect(Math.min(...inks(vertices, 3))).toBeLessThan(-1); // painted as its rider's
      expect(Math.min(...inks(vertices, 5).filter((b) => b > -4.5))).toBeLessThan(-2.5); // the rear lamp glows
    }
  }
  const bike: BodyTraffic = { at: [0, 0, 0], mesh: make(1.05, 0).frame, scale: 1, turn: [1, 0], ink: [], step: 0 }, parts: BodyTraffic[] = [];
  const rider: Figure = { id: "cycle.34", unit, act: "ride", stride: 0, x: -.2, y: .74 - .45 * unit, z: 0, ahead: 1, across: 0, room: 0 };
  pedals(bike, rider, parts, [41 * unit, 0, 0]);
  expect(vehicleParts(bike.mesh!)).toBeUndefined();
  expect(parts.filter((part) => part.rig?.[2] === RigKind.wheel)).toHaveLength(0);
  expect(rider.act).toBe("upright");
  const drawn = [79, 81].map((away) => { pedals(bike, rider, parts, [away * unit, 0, 0]); return bike.mesh!.triangleIndices!.length; });
  expect(drawn).toEqual([3, 4].map((level) => make(1.05, level).frame.triangleIndices!.length));
});
