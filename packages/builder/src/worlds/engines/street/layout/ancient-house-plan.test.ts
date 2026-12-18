import assert from "node:assert/strict";
import { test } from "vitest";
import { inFootprint, pointInRing, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { rectangle, romanHousePlan, type HousePlan } from "./ancient-house-plan.ts";
import { nearestOnRing } from "./city-map-plane.ts";
import { cityMap } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { pompeiiHouse, servicePlace } from "./pompeii-house-plan.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";

const plots = cityMap("pompeii").buildings.flatMap(b => {
  const plan = pompeiiHouse(b);
  return plan ? [{ b, plan }] : [];
});
const named = (id: string) => {
  const item = plots.find(({plan}) => plan.id === id);
  assert.ok(item, "missing plot " + id);
  return item;
};

function verify(plan: HousePlan): void {
  const byId = new Map(plan.rooms.map(r => [r.id,r.ring]));
  const outside = ["street","balcony","landing","privy"];
  const reached = new Set(["street","landing"]);
  for (const [a,b,x,z,w] of plan.doors) {
    for (const id of [a,b]) {
      const wall = outside.includes(id) ? plan.plot : byId.get(id);
      assert.ok(wall, plan.id+" unknown endpoint "+id);
      const holes = plan.rooms.find(r => r.id === id)?.holes ?? [];
      assert.ok([wall,...holes].some(r => nearestOnRing([x,z],r).distance < w/2+.18), plan.id+" blocked opening "+id);
    }
  }
  for (let n=-1;n!==reached.size;) {
    n = reached.size;
    for (const [a,b] of plan.doors) if (reached.has(a) || reached.has(b)) reached.add(a).add(b);
  }
  for (const {id,ring} of plan.rooms) {
    assert.ok(reached.has(id), plan.id+" isolated room "+id);
    assert.ok(ringArea(ring) > .29);
    for (const [i,p] of ring.entries()) {
      const q = ring[(i+1)%ring.length]!;
      const mid: Point2 = [(p[0]+q[0])/2,(p[1]+q[1])/2];
      for (const v of [p,mid]) assert.ok(pointInRing(v,plan.plot) || nearestOnRing(v,plan.plot).distance<.00001,
        plan.id+" room outside plot "+id);
    }
  }
}

test("all Forum district room floors fit their plots and their openings connect", () => {
  assert.ok(plots.length >= 400);
  assert.ok(plots.filter(({plan}) => plan.source === "survey").length >= 380);
  for (const {plan} of plots) verify(plan);
});

test("an unsurveyed domus follows the skewed frontage and keeps the axial rooms", () => {
  const plan = romanHousePlan({ id:"test", plot:[[0,0],[14,0],[16,23],[9,27],[0,26]], shops:true });
  assert.equal(plan.source,"generated");
  verify(plan);
  for (const use of ["atrium","tablinum","peristyle","kitchen","triclinium","fauces","ala","cubiculum","taberna"]) {
    assert.ok(plan.rooms.some(r => r.use === use),use);
  }
  const supplied = romanHousePlan({ id:"test", plot:plan.plot, rooms:[{ id:"a",use:"room",ring:rectangle([1,4,0,3]) }] });
  assert.deepEqual(supplied.rooms.map(r => r.id),["a"]);
});

test("the Tragic Poet leaves both courts open, with individually paintable walls and floors", () => {
  const {plan} = named("r6-i8-p5");
  assert.equal(plan.rooms.length,20);
  assert.deepEqual(plan.rooms.filter(r => r.use === "taberna").map(r => r.id),["2a","2b"]);
  const shell = pompeiiHouseMesh(plan,false), near = pompeiiHouseMesh(plan,true);
  for (const r of plan.rooms) {
    const id = plan.id+"/"+r.id;
    assert.ok(near.owners.has(id+"/floor"),id);
    assert.ok([...near.owners.keys()].some(k => k.startsWith(id+"/wall/")),id);
  }
  assert.ok(near.owners.has(plan.id+"/1/cave-canem"));
  const roof = shell.owners.get(plan.id+"/roof")!;
  const area = roof.faces.reduce((sum,f) => sum+ringArea(f.points.map(p => [p[0]!,p[2]!])),0)/2;
  const courts = Object.values(plan.courts).reduce((sum,r) => sum+ringArea(rectangle(r)),0);
  assert.ok(Math.abs(area+courts-ringArea(plan.plot))<.001);
  const key = plan.id+"/8/floor";
  const coloured = pompeiiHouseMesh(plan,true,{[key]:"#00ff00"});
  assert.deepEqual(coloured.owners.get(key)?.faces[0]?.paint.rgb,[0,1,0]);
});

test("resident destinations stand in the mapped shops, with separate staff positions", () => {
  for (const [id,place] of [["r7-i5-p17","vii-5-17-thermopolium"],["r7-i2-p33","vii-2-33-thermopolium"],["r7-i12-p18","vii-12-18-lupanar"]] as const) {
    const {plan,b} = named(id);
    const destination = servicePlace("pompeii",b,place);
    assert.ok(destination && plan.place);
    assert.ok(pointInRing(destination.stand,b.rings[0]!) && pointInRing(plan.place.staff,b.rings[0]!));
    assert.notDeepEqual(destination.stand,plan.place.staff);
    assert.equal(servicePlace("rome",b,place),undefined);
    assert.ok(pompeiiHouseMesh(plan,true).vertexCount > pompeiiHouseMesh(plan,false).vertexCount);
  }
  const { plan } = named("r7-i12-p18");
  assert.equal(plan.rooms.filter(r => r.use === "cubiculum").length,10);
  assert.ok(plan.doors.some(([a,b]) => a === "landing" && b === "upper-a"));
  assert.ok(named("r7-i12-p20").plan.doors.some(([a,b]) => a === "street" && b === "g"));
});

test("furniture fits the irregular kitchen, dining room and mill rooms", () => {
  for (const [id,room] of [["r6-i8-p5","13"],["r6-i8-p5","15"],["r7-i12-p13","d"],["r7-i2-p3","o"]] as const) {
    const {plan} = named(id);
    const floor = plan.rooms.find(r => r.id === room)!;
    const fittings = pompeiiHouseMesh(plan,true).owners.get(id+"/"+room+"/fittings");
    assert.ok(fittings?.faces.length,id+" "+room);
    for (const face of fittings.faces) for (const [x,,z] of face.points) {
      assert.ok(pointInRing([x!,z!],floor.ring),id+" fittings outside "+room);
    }
  }
});

test("the upper landing opens through both stair walls above the privy", () => {
  const {plan} = named("r7-i12-p20");
  assert.equal(plan.source,"survey");
  const mesh = pompeiiHouseMesh(plan,true);
  assert.ok(mesh.owners.has(plan.id+"/g/latrine"));
  const head = [...mesh.owners].filter(([key]) => key.startsWith(plan.id+"/g/upper/wall/"))
    .flatMap(([,owner]) => owner.faces).filter(f => f.points.every(p => p[1]!>=5.59));
  assert.ok(head.length);
});


test("the inner room of VIII.4.12 cuts a hole in the surrounding floor", () => {
  const {plan} = named("r8-i4-p12");
  const outer = plan.rooms.find(r => r.id === "i")!, inner = plan.rooms.find(r => r.id === "k")!;
  assert.deepEqual(outer.holes,[inner.ring]);
  const floor = pompeiiHouseMesh(plan,true).owners.get(plan.id+"/i/floor")!;
  const area = floor.faces.reduce((sum,f) => sum+ringArea(f.points.map(p => [p[0]!,p[2]!])),0);
  assert.ok(Math.abs(area+ringArea(inner.ring)-ringArea(outer.ring))<.001);
});

test("every fitted district counter and mill stands on its assigned floor", () => {
  let counters = 0, bakeries = 0;
  for (const {plan} of plots) for (const room of plan.rooms) {
    if (!room.counter && room.use !== "bakery") continue;
    if (room.counter) counters++;
    else bakeries++;
    const key = plan.id+"/"+room.id;
    const fittings = pompeiiHouseMesh(plan,true).owners.get(key+"/fittings");
    assert.ok(fittings?.faces.length,key);
    for (const face of fittings.faces) for (const [x,,z] of face.points) {
      assert.ok(pointInRing([x!,z!],room.ring),key+" fittings outside floor");
    }
  }
  assert.ok(counters>=28 && bakeries>=9);
});

test("service rooms and stair landings clear raised street paving at the terrain seat", () => {
  for (const {plan} of plots) {
    if (plan.place || plan.special === "stair") assert.ok(plan.sill>.12,plan.id);
  }
});

test("inferred street doorways center inside the room frontage span without cutting jamb returns", () => {
  const countRoomCuts = (ring: readonly Point2[], px: number, pz: number, w: number): number => {
    const rad = w / 2 + 0.18;
    let count = 0;
    ring.forEach(([x, z], i) => {
      const [u, v] = ring[(i + 1) % ring.length]!, len = Math.hypot(u - x, v - z);
      if (len < 0.005) return;
      const c = (u - x) / len, s = (v - z) / len;
      const t = (px - x) * c + (pz - z) * s, d = (pz - z) * c - (px - x) * s;
      if (Math.abs(d) > rad) return;
      const half = Math.sqrt(rad * rad - d * d);
      if (Math.min(len, t + half) - Math.max(0, t - half) > 0.02) count++;
    });
    return count;
  };
  for (const id of ["r8-i2-p39", "r8-i2-p36", "r7-i4-p42", "r7-i5-p14", "r7-i5-p16", "r7-i12-p22", "r7-i16-p13", "r8-i5-p17"] as const) {
    const { plan } = named(id);
    const door = plan.doors.find(([from]) => from === "street");
    assert.ok(door, id + " has street door");
    const room = plan.rooms.find((r) => r.id === door[1])!;
    assert.equal(countRoomCuts(room.ring, door[2], door[3], door[4]), 1, id + " cuts only its single frontage edge");
  }
  // VIII.2.39 interior threshold a->b also stays inside its single jamb span (no floating interior lintel bars).
  {
    const { plan } = named("r8-i2-p39");
    const inner = plan.doors.find(([from, to]) => from === "a" && to === "b");
    assert.ok(inner, "r8-i2-p39 has inner a->b door");
    const roomA = plan.rooms.find((r) => r.id === "a")!;
    assert.equal(countRoomCuts(roomA.ring, inner[2], inner[3], inner[4]), 1, "r8-i2-p39 a->b cuts single edge");
  }
  // Stepped L-shaped fauces: narrow 1.1 m street mouth widens to 2.6 m inside.
  const stepped = romanHousePlan({
    id: "stepped-fauces",
    plot: rectangle([0, 10, 0, 10]),
    rooms: [{ id: "a", use: "fauces", ring: [[1, 0], [2.1, 0], [2.1, 0.4], [3.6, 0.4], [3.6, 4], [1, 4]] }],
  });
  verify(stepped);
  const [, , dx, , dw] = stepped.doors[0]!;
  assert.ok(Math.abs(dx - 1.55) < 0.05, `door centered on 1.1 m street mouth, got x=${dx}`);
  assert.equal(countRoomCuts(stepped.rooms[0]!.ring, stepped.doors[0]![2], stepped.doors[0]![3], dw), 1);
});

test("district houses keep street doors on open street edges rather than party walls (beats 5c590e120)", () => {
  const map = cityMap("pompeii");
  const { projection } = cityById("pompeii");
  const [W, S] = projection.point([40.7479, 14.4822]);
  const [E, N] = projection.point([40.7512, 14.4884]);
  const visible = map.buildings.filter((b) => !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) >= 3);
  const isDoorBlocked = (b: typeof plots[number]["b"], plan: typeof plots[number]["plan"], px: number, pz: number): boolean => {
    const nr = nearestOnRing([px, pz], plan.plot);
    let [nx, nz] = nr.normal;
    if (pointInRing([nr.at[0] + nx * 0.05, nr.at[1] + nz * 0.05], plan.plot)) { nx = -nx; nz = -nz; }
    const out = plan.world(nr.at[0] + nx * 0.8, nr.at[1] + nz * 0.8);
    return visible.some((o) => o !== b && inFootprint(out, o.rings));
  };
  let districtCount = 0;
  let blockedDistrict = 0;
  for (const { b, plan } of plots) {
    if (b.box[1] < W || b.box[0] > E || b.box[3] < N || b.box[2] > S) continue;
    districtCount++;
    const sdoor = plan.doors.find(([from]) => from === "street");
    assert.ok(sdoor, plan.id + " has street door");
    if (isDoorBlocked(b, plan, sdoor[2], sdoor[3])) blockedDistrict++;
  }
  assert.ok(districtCount >= 500, `expected >= 500 district plots, got ${districtCount}`);
  // Baseline 5c590e120 had 31 blocked district doors; commit 740d97743 regressed to 65. Tip stays <= 5 (1 total).
  assert.ok(blockedDistrict <= 5, `expected <= 5 party-wall-blocked district doors (5c590e120 had 31), got ${blockedDistrict}`);
  for (const id of ["r7-i4-p42", "r7-i5-p14", "r7-i5-p16", "r7-i12-p22", "r7-i16-p13", "r8-i5-p17", "r8-i2-p39", "r8-i2-p36"] as const) {
    const { b, plan } = named(id);
    const sdoor = plan.doors.find(([from]) => from === "street")!;
    assert.equal(isDoorBlocked(b, plan, sdoor[2], sdoor[3]), false, id + " street door must face open street");
  }
});
