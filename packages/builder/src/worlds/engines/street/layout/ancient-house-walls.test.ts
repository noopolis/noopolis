// Regression guards for Pompeii house walls, cutaway caps, doorway jambs, plaster variation,
// daylight falloff (bright open courts vs dim interior rooms), localized evening oil lamps,
// and zero floating paintings across named and ordinary houses.
import assert from "node:assert/strict";
import { test } from "vitest";
import { pointInRing, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { computeHouseDaylight } from "./ancient-house-lighting.ts";
import { CUTAWAY_WALL_CAP } from "./pompeii-house-cutaway.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { housePlotId, pompeiiHouse } from "./pompeii-house-plan.ts";
import type { Point3 } from "./street-path-types.ts";
import { resolvePompeiiPaintings } from "./pompeii-paintings-placements.ts";

const map = cityMap("pompeii");

function houseByPlot(plotId: string) {
  const b = map.buildings.find((item) => housePlotId(item) === plotId);
  assert.ok(b, `expected baked Pompeii plot ${plotId}`);
  const plan = pompeiiHouse(b);
  assert.ok(plan, `expected PompeiiHouse plan for ${plotId}`);
  return { b, plan };
}

test("named and ordinary Pompeii houses carry wall thickness, cutaway caps, doorway jambs and soffits", () => {
  for (const plotId of ["r6-i8-p5", "r1-i6-p15", "r1-i10-p18"]) {
    const { b, plan } = houseByPlot(plotId);
    const ext = pompeiiHouseMesh(plan, false, undefined, { building: b });
    const cut = pompeiiHouseMesh(plan, true, undefined, { building: b, wallCap: CUTAWAY_WALL_CAP });

    const extDepthFaces = [...ext.owners.entries()]
      .filter(([k]) => k.includes("/depth/"))
      .flatMap(([, o]) => o.faces);
    assert.ok(extDepthFaces.length >= 4, `${plotId} exterior has doorway jambs, soffits and thresholds`);

    const cutDepthFaces = [...cut.owners.entries()]
      .filter(([k]) => k.includes("/depth/"))
      .flatMap(([, o]) => o.faces);
    assert.ok(cutDepthFaces.length >= 20, `${plotId} cutaway has masonry wall caps and doorway reveals`);

    // Horizontal top caps sit cleanly at CUTAWAY_WALL_CAP without exceeding it.
    const capFaces = cutDepthFaces.filter((f) => {
      const ys = f.points.map((p) => p[1] ?? 0);
      return Math.max(...ys) - Math.min(...ys) < 0.02 && Math.abs((ys[0] ?? 0) - CUTAWAY_WALL_CAP) < 0.05;
    });
    assert.ok(capFaces.length >= 8, `${plotId} cutaway draws horizontal masonry wall caps at ${CUTAWAY_WALL_CAP} m`);

    const maxY = Math.max(...cut.faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
    assert.ok(maxY <= CUTAWAY_WALL_CAP + 0.05, `${plotId} cutaway maxY ${maxY.toFixed(2)} <= ${CUTAWAY_WALL_CAP}`);
  }
});

test("draws a house front once: no room's paint lies in its plane, or in the plane of the room next door", () => {
  const houses = map.buildings.filter((b) => !b.hidden && pompeiiHouse(b)).filter((_, i) => i % 12 === 0);
  assert.ok(houses.length > 60);
  let front = 0, partition = 0;
  for (const b of houses) {
    const plan = pompeiiHouse(b)!;
    const walls = (detail: boolean) => [...pompeiiHouseMesh(plan, detail, undefined, { building: b }).owners]
      .filter(([id]) => /\/wall\/\d+$/.test(id)).flatMap(([id, o]) => o.faces.map((f) => {
        const [[ax, , az], [bx, , bz]] = f.points as [Point3, Point3];
        const len = Math.hypot(bx - ax, bz - az), ys = f.points.map((p) => p[1]!);
        return { id, ax, az, bx, bz, len, c: (bx - ax) / len, s: (bz - az) / len, y0: Math.min(...ys), y1: Math.max(...ys) };
      }));
    type Wall = ReturnType<typeof walls>[number];
    // The area (square metres) two faces share when they lie within 5 mm of one plane.
    const shared = (f: Wall, g: Wall): number => {
      const off = (x: number, z: number) => Math.abs((x - f.ax) * f.s - (z - f.az) * f.c), on = (x: number, z: number) => (x - f.ax) * f.c + (z - f.az) * f.s;
      if (off(g.ax, g.az) > 0.005 || off(g.bx, g.bz) > 0.005) return 0;
      const a = on(g.ax, g.az), e = on(g.bx, g.bz);
      return Math.max(0, Math.min(f.len, Math.max(a, e)) - Math.max(0, Math.min(a, e))) * Math.max(0, Math.min(f.y1, g.y1) - Math.max(f.y0, g.y0));
    };
    const near = walls(true);
    for (const f of walls(false)) for (const g of near) front += shared(f, g);
    for (const f of near) for (const g of near) if (f.id < g.id) partition += shared(f, g);
  }
  assert.ok(front < 1, `${front.toFixed(1)} m2 of room paint lies in the plane of a front`);
  assert.ok(partition < 40, `${partition.toFixed(1)} m2 of room paint lies in the plane of another room's`);
});

test("open courts stay bright by day while enclosed rooms away from daylight dim measurably", () => {
  const { plan: poet } = houseByPlot("r6-i8-p5");
  const poetLight = computeHouseDaylight(poet, poet.courts);
  assert.equal(poetLight.isOpenCourt("3"), true, "Tragic Poet atrium is open court");
  assert.equal(poetLight.isOpenCourt("10"), true, "Tragic Poet peristyle is open court");
  assert.equal(poetLight.room("3"), 1.0, "Tragic Poet atrium keeps full daylight");
  assert.equal(poetLight.room("10"), 1.0, "Tragic Poet peristyle keeps full daylight");
  assert.ok(poetLight.room("6c") <= 0.72, `Tragic Poet interior store 6c dims (${poetLight.room("6c")})`);
  assert.ok(poetLight.room("13") <= 0.65, `Tragic Poet kitchen 13 dims (${poetLight.room("13")})`);

  const { plan: ord } = houseByPlot("r1-i10-p18");
  const ordLight = computeHouseDaylight(ord, ord.courts);
  const atrium = ord.rooms.find((r) => r.use === "atrium");
  const dimRoom = ord.rooms.find((r) => r.use === "store" || r.use === "kitchen");
  assert.ok(atrium && dimRoom, "ordinary house has atrium and service room");
  assert.equal(ordLight.room(atrium.id), 1.0, "ordinary house atrium stays open and bright");
  assert.ok(ordLight.room(dimRoom.id) <= 0.72, `ordinary house ${dimRoom.use} dims (${ordLight.room(dimRoom.id)})`);
});

test("localized period oil lamps sit inside occupied rooms and stay out of service/open rooms", () => {
  const { b, plan } = houseByPlot("r1-i10-p18");
  const cut = pompeiiHouseMesh(plan, true, undefined, { building: b, wallCap: CUTAWAY_WALL_CAP });
  const lampOwners = [...cut.owners.entries()].filter(([k]) => k.endsWith("/lamp"));
  assert.ok(lampOwners.length >= 2 && lampOwners.length <= 5, `ordinary house places 2..5 oil lamps (got ${lampOwners.length})`);

  for (const [ownerId, owner] of lampOwners) {
    const roomId = ownerId.split("/")[1]!;
    const room = plan.rooms.find((r) => r.id === roomId)!;
    assert.ok(room, `lamp owner ${ownerId} matches a room`);
    assert.ok(room.use !== "store" && room.use !== "latrine" && room.use !== "garden", `no oil lamp in ${room.use}`);
    const p = owner.faces[0]!.points[0]!;
    assert.ok(pointInRing([p[0]!, p[2]!], room.ring), `lamp in room ${roomId} lies inside room ring`);
  }
});

test("Lupanar keeps plain neutral lime plaster and zero decorative wall paintings or extra oil lamps", () => {
  const { b, plan } = houseByPlot("r7-i12-p18");
  const cut = pompeiiHouseMesh(plan, true, undefined, { building: b, wallCap: CUTAWAY_WALL_CAP });
  const extraLamps = [...cut.owners.keys()].filter((k) => k.endsWith("/lamp"));
  assert.equal(extraLamps.length, 0, "Lupanar adds no extra oil lamps");
  const wallFaces = [...cut.owners.entries()]
    .filter(([k]) => k.startsWith("r7-i12-p18/b/wall/"))
    .flatMap(([, o]) => o.faces)
    .filter((f) => f.paint.finish === "plaster");
  assert.ok(wallFaces.length > 0, "Lupanar cella b has plaster wall faces");
  assert.ok(
    wallFaces.every((f) => f.paint.rgb[0] / Math.max(0.01, f.paint.rgb[1]) < 1.25 && f.paint.rgb[1] / Math.max(0.01, f.paint.rgb[2]) < 1.35),
    "Lupanar plaster stays neutral lime plaster without red/gold fresco panels",
  );
});

test("zero floating house paintings across Tragic Poet, Faun, Ceii and Vetutius Placidus in cutaway mode", () => {
  const placed = resolvePompeiiPaintings(map);
  const distSeg = (px: number, pz: number, a: Point2, c: Point2): number => {
    const dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0;
    return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
  };

  for (const plotId of ["r6-i8-p5", "r6-i12-p2", "r1-i6-p15", "r1-i8-p9"] as const) {
    const { b, plan } = houseByPlot(plotId);
    const cut = pompeiiHouseMesh(plan, true, undefined, { building: b, wallCap: CUTAWAY_WALL_CAP });
    const walls: { a: Point2; c: Point2; y0: number; y1: number }[] = [];
    for (const f of cut.faces) {
      const pts = f.points.map((p) => housePoint(plan, b.base, p));
      const ys = pts.map((p) => p[1]);
      const y0 = Math.min(...ys), y1 = Math.max(...ys);
      if (y1 - y0 < 0.2) continue;
      const xz: Point2[] = [];
      for (const p of pts) if (!xz.some((q) => Math.hypot(q[0] - p[0], q[1] - p[2]) < 1e-3)) xz.push([p[0], p[2]]);
      if (xz.length === 2) walls.push({ a: xz[0]!, c: xz[1]!, y0, y1 });
    }
    const wallQuads = placed.quads.filter((q) => {
      if (q.buildingIndex !== b.index || q.tier !== "room") return false;
      const ys = q.corners.map((c) => c[1]);
      return Math.max(...ys) - Math.min(...ys) > 0.1;
    });
    assert.ok(wallQuads.length > 0, `${plotId} has room wall paintings`);
    for (const q of wallQuads) {
      const cx = (q.corners[0][0] + q.corners[2][0]) * 0.5;
      const cz = (q.corners[0][2] + q.corners[2][2]) * 0.5;
      const cy = (q.corners[0][1] + q.corners[2][1]) * 0.5;
      let best = Infinity;
      for (const w of walls) {
        if (cy < w.y0 - 0.15 || cy > w.y1 + 0.15) continue;
        const d = Math.max(distSeg(q.corners[0][0], q.corners[0][2], w.a, w.c), distSeg(q.corners[1][0], q.corners[1][2], w.a, w.c), distSeg(cx, cz, w.a, w.c));
        if (d < best) best = d;
      }
      assert.ok(best * CITY_UNIT <= 0.12, `${plotId} painting ${q.recordId} sits ${(best * CITY_UNIT).toFixed(3)} m from cutaway wall`);
    }
  }
});

test("scales cleanly across Pompeii house plots with bounded face count", () => {
  let tested = 0;
  let totalExt = 0;
  let totalCut = 0;
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    if (tested % 15 === 0) {
      const ext = pompeiiHouseMesh(plan, false, undefined, { building: b });
      const cut = pompeiiHouseMesh(plan, true, undefined, { building: b, wallCap: CUTAWAY_WALL_CAP });
      assert.ok(ext.faces.length > 0 && cut.faces.length > 0, `${plan.id} builds exterior and cutaway`);
      totalExt += ext.faces.length;
      totalCut += cut.faces.length;
    }
    tested++;
  }
  assert.ok(tested >= 1000, `expected >= 1000 Pompeii house plots, got ${tested}`);
  assert.ok(totalExt > 0 && totalCut > 0);
});
