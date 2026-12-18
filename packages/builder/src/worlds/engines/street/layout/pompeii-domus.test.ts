// Regression guards for Pompeii Roman domus architecture, pilot houses, role inference, door routes,
// preservation of small shop dwellings and irregular plans, and absence of modern fittings.
import assert from "node:assert/strict";
import { test } from "vitest";
import { courtOpening, type HousePlan } from "./ancient-house-plan.ts";
import { cityMap } from "./city-map-data.ts";
import { boxOf } from "./city-map-plane.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";

const map = cityMap("pompeii");

function houseById(id: string) {
  const b = map.buildings.find((lot) => pompeiiHouse(lot)?.id === id);
  assert.ok(b, `missing building for ${id}`);
  return { b, plan: pompeiiHouse(b)! };
}

function reachable(plan: HousePlan, from: string): Set<string> {
  const seen = new Set([from]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const [a, b] of plan.doors) {
      if (a === cur && !seen.has(b)) { seen.add(b); queue.push(b); }
      else if (b === cur && !seen.has(a)) { seen.add(a); queue.push(a); }
    }
  }
  return seen;
}

const PILOT_SPECS = [
  { id: "r6-i8-p5", name: "House of the Tragic Poet", atria: ["3"], tablinum: "8", courts: ["10"], tetrastyle: [] as string[], uncolonnaded: [] as string[] },
  { id: "r6-i12-p2", name: "House of the Faun", atria: ["27", "7"], tablinum: "33", courts: ["36", "39"], tetrastyle: ["7"], uncolonnaded: [] as string[] },
  { id: "r1-i6-p15", name: "House of the Ceii", atria: ["b"], tablinum: "d", courts: ["h"], tetrastyle: ["b"], uncolonnaded: ["h"] },
] as const;

test("all three pilot houses have inward-sloping compluviate atrium roofs above centred recessed impluvia and axial tablina", () => {
  for (const spec of PILOT_SPECS) {
    const { plan } = houseById(spec.id);
    const shell = pompeiiHouseMesh(plan, false);
    const detail = pompeiiHouseMesh(plan, true);
    const roof = shell.owners.get(plan.id + "/roof");
    assert.ok(roof, `${spec.name} roof exists`);

    // Verify every pilot atrium has an open compluvium directly above a centred recessed impluvium and 4 inward roof slopes.
    for (const atriumId of spec.atria) {
      const room = plan.rooms.find((r) => r.id === atriumId);
      assert.equal(room?.use, "atrium", `${spec.name} room ${atriumId} is an atrium`);
      const opening = plan.courts[atriumId] ?? courtOpening(room!);
      assert.ok(opening, `${spec.name} atrium ${atriumId} has compluvium opening`);
      const [cl, cr, cn, cf] = opening;
      const cx = (cl + cr) / 2, cz = (cn + cf) / 2;

      // Impluvium basin exists in detail court, is recessed below floor level (y < 0), and centred under compluvium.
      const courtOwner = detail.owners.get(`${plan.id}/${atriumId}/court`);
      assert.ok(courtOwner && courtOwner.faces.length > 0, `${spec.name} atrium ${atriumId} court geometry exists`);
      const minY = Math.min(...courtOwner.faces.flatMap((f) => f.points.map((p) => p[1]!)));
      assert.ok(minY <= -0.15, `${spec.name} atrium ${atriumId} impluvium is recessed below floor (minY=${minY.toFixed(3)})`);
      const waterFaces = courtOwner.faces.filter((f) => f.paint.rgb[2] > f.paint.rgb[0] + 0.1);
      assert.ok(waterFaces.length > 0, `${spec.name} atrium ${atriumId} has turquoise rainwater surface`);
      const wxs = waterFaces.flatMap((f) => f.points.map((p) => p[0]!));
      const wzs = waterFaces.flatMap((f) => f.points.map((p) => p[2]!));
      const wx = (Math.min(...wxs) + Math.max(...wxs)) / 2;
      const wz = (Math.min(...wzs) + Math.max(...wzs)) / 2;
      assert.ok(Math.hypot(wx - cx, wz - cz) <= 0.05, `${spec.name} impluvium centred under compluvium`);

      // At least 4 top roof trapezoid quads slope strictly inward toward (cx, cz).
      let inwardCount = 0;
      for (const face of roof.faces) {
        if (face.points.length !== 4) continue;
        const pts = face.points as [number[], number[], number[], number[]];
        const ys = pts.map((p) => p[1]!);
        const yMin = Math.min(...ys), yMax = Math.max(...ys);
        if (yMax - yMin < 0.25) continue;
        // Check vertices closest to compluvium edge lie on this opening and are lower than outer vertices.
        const lowPts = pts.filter((p) => p[1]! <= yMin + 0.02);
        const highPts = pts.filter((p) => p[1]! >= yMax - 0.02);
        if (lowPts.length !== 2 || highPts.length !== 2) continue;
        const lowMid: [number, number] = [(lowPts[0]![0]! + lowPts[1]![0]!) / 2, (lowPts[0]![2]! + lowPts[1]![2]!) / 2];
        const highMid: [number, number] = [(highPts[0]![0]! + highPts[1]![0]!) / 2, (highPts[0]![2]! + highPts[1]![2]!) / 2];
        const onThisOpening = lowMid[0] >= cl - 0.05 && lowMid[0] <= cr + 0.05 && lowMid[1] >= cn - 0.05 && lowMid[1] <= cf + 0.05;
        if (!onThisOpening) continue;
        const lowDist = Math.hypot(lowMid[0] - cx, lowMid[1] - cz);
        const highDist = Math.hypot(highMid[0] - cx, highMid[1] - cz);
        // Top terracotta surface sits above h + 0.1 (underside soffit sits at h).
        if (highDist > lowDist + 0.15 && yMin > plan.height + 0.08) inwardCount++;
      }
      assert.ok(inwardCount >= 4, `${spec.name} atrium ${atriumId} has 4 inward compluviate roof slopes (got ${inwardCount})`);

      // Tetrastyle flag and 4 corner columns where archaeologically attested.
      if ((spec.tetrastyle as readonly string[]).includes(atriumId)) {
        assert.equal(room!.tetrastyle, true, `${spec.name} atrium ${atriumId} is tetrastyle`);
        assert.ok(courtOwner.faces.length >= 120, `${spec.name} tetrastyle atrium ${atriumId} includes 4 corner columns`);
      }
    }

    // Tablinum lies behind the primary atrium on the fauces-atrium longitudinal axis.
    const tab = plan.rooms.find((r) => r.id === spec.tablinum);
    const mainAtrium = plan.rooms.find((r) => r.id === spec.atria[0])!;
    assert.equal(tab?.use, "tablinum", `${spec.name} tablinum ${spec.tablinum} assigned`);
    const [al, ar, , af] = boxOf(mainAtrium.ring);
    const [tl, tr, tn] = boxOf(tab!.ring);
    const aCx = (al + ar) / 2, tCx = (tl + tr) / 2;
    assert.ok(tn >= af - 1.0, `${spec.name} tablinum lies behind atrium`);
    assert.ok(Math.abs(tCx - aCx) <= Math.max(3.2, (ar - al) * 0.45), `${spec.name} tablinum sits on atrium axis`);

    // Uncolonnaded walled gardens (House of the Ceii h) have no peristyle colonnade columns.
    for (const gId of spec.uncolonnaded) {
      const g = plan.rooms.find((r) => r.id === gId);
      assert.equal(g?.use, "garden", `${spec.name} room ${gId} is an uncolonnaded walled garden`);
      const gCourt = detail.owners.get(`${plan.id}/${gId}/court`);
      assert.ok(gCourt && gCourt.faces.length > 0 && gCourt.faces.length < 180, `${spec.name} garden ${gId} has plantings without peristyle colonnade`);
    }
  }
});

test("door routes connect street to atrium and atrium to peristyle or garden across pilot and citywide domus", () => {
  for (const spec of PILOT_SPECS) {
    const { plan } = houseById(spec.id);
    const fromStreet = reachable(plan, "street");
    for (const atriumId of spec.atria) {
      assert.ok(fromStreet.has(atriumId), `${spec.name} street door reaches atrium ${atriumId}`);
      const fromAtrium = reachable(plan, atriumId);
      for (const courtId of spec.courts) {
        assert.ok(fromAtrium.has(courtId), `${spec.name} atrium ${atriumId} reaches rear court ${courtId}`);
      }
    }
  }
  let atriumHouses = 0;
  let routedCourts = 0;
  let totalWithCourt = 0;
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    const atria = plan.rooms.filter((r) => r.use === "atrium");
    if (!atria.length) continue;
    atriumHouses++;
    const fromStreet = reachable(plan, "street");
    for (const a of atria) assert.ok(fromStreet.has(a.id), `${plan.id} street reaches atrium ${a.id}`);
    const courts = plan.rooms.filter((r) => r.use === "peristyle" || r.use === "garden");
    if (courts.length) {
      totalWithCourt++;
      const fromAtrium = reachable(plan, atria[0]!.id);
      if (courts.some((c) => fromAtrium.has(c.id))) routedCourts++;
    }
  }
  assert.ok(atriumHouses >= 350, `expected >= 350 citywide atrium houses, got ${atriumHouses}`);
  assert.equal(routedCourts, totalWithCourt, "every atrium house with a rear court connects atrium to garden/peristyle");
});

test("small shop dwellings and irregular plans keep their room layout with zero forced atria, and unexcavated houses flag reconstructed", () => {
  let smallShops = 0;
  let irregulars = 0;
  let reconstructed = 0;
  for (const b of map.buildings) {
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    if (plan.reconstructed) reconstructed++;
    if (plan.planKind === "shop-dwelling") {
      smallShops++;
      assert.equal(plan.rooms.some((r) => r.use === "atrium"), false, `${plan.id} shop dwelling must not force an atrium`);
    }
    if (plan.planKind === "irregular") {
      irregulars++;
      assert.equal(plan.rooms.some((r) => r.use === "atrium"), false, `${plan.id} irregular plan must not force an atrium`);
    }
    if (plan.source === "survey" && plan.rooms.length < 5) {
      assert.equal(plan.rooms.some((r) => r.use === "atrium"), false, `${plan.id} small surveyed lot (<5 rooms) must not force an atrium`);
    }
  }
  assert.ok(smallShops >= 500, `preserved >= 500 small shop dwellings (got ${smallShops})`);
  assert.ok(irregulars >= 20, `preserved >= 20 irregular plans (got ${irregulars})`);
  assert.ok(reconstructed >= 120, `reconstructed >= 120 houses without room data (got ${reconstructed})`);
});
