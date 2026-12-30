import assert from "node:assert/strict";
import { beforeAll, test } from "vitest";
import { loadPeopleFile } from "#library-people";
import { bedMotion, linenAt, linenFrame, restLegLength, restSkeleton, sleeperMatrices, type LinenPlan, type OpenFlat, type PlacedBed } from "../layout/index.ts";
import { roomMetre } from "./flat-furniture.ts";
import { poseResident, tuckedIn } from "./flat-rig.ts";
import { FlatTasks } from "./flat-tasks.ts";
import { coverPatches, drape } from "./linen-cover.ts";
import { pillowCount, pillows, weights } from "./linen-pad.ts";
import { CHILD, fileOf, nearChild, withChildren } from "./library/child.ts";
import { choose, chooseHousehold, isCovered } from "./library/choice.ts";
import { measureResident } from "./library/near.ts";
import { readNear, readPeople, type PeopleData } from "./library/pack.ts";
import { bedHairOf, roomFigures, splitFigures } from "./library/split.ts";
import { berlinSociety } from "../../../simulation/cities/berlin-society.ts";
import { amsterdamSociety } from "../../../simulation/cities/amsterdam-society.ts";
import { liveBodyLooks, setRenderLook, type LiveLooks } from "../../core/index.ts";
import { clothes } from "./flat-apparel.ts";
import { personOf } from "./look-person-traits.ts";
import { BufferGeometry, Mesh, RawShaderMaterial } from "three";
import { crowdFragment, crowdVertex } from "./library/shader.ts";
import type { BodyTraffic } from "./body-parts.ts";
import type { TrafficItem } from "./scene-input.ts";

let data: PeopleData;
beforeAll(async () => { data = withChildren(await readPeople((await loadPeopleFile("people"))!)); });

const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };

function maxNear(pts: readonly number[][], x: number, z: number, r = .05): number {
  return Math.max(...pts.filter(p => Math.hypot(p[0]! - x, p[2]! - z) < r).map(p => p[1]!));
}

function sheetHeight(state: ReturnType<typeof linenAt>, sleeps: ReadonlyMap<string, ReturnType<typeof bedMotion>>, metre: number) {
  const { width } = linenFrame(state.plan.keeper), loads = weights(state, sleeps, metre), pts: [number, number, number][] = [];
  drape((x, y, z) => pts.push([x, y, z]), width, state, loads, 0, false);
  const cols = coverPatches[0][1], rows = coverPatches[0][0], stride = rows + 1;
  const tris: [number, number, number][][] = [];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = pts[i * stride + j]!, b = pts[i * stride + j + 1]!, c = pts[(i + 1) * stride + j]!, d = pts[(i + 1) * stride + j + 1]!;
    tris.push([a, b, c], [b, d, c]);
  }
  const hemAt = (x: number) => pts[Math.max(0, Math.min(cols, Math.round((x / (width * .5 + .053) + 1) * cols * .5))) * stride]![2];
  const at = (x: number, z: number): number | undefined => {
    let best: number | undefined;
    for (const [a, b, c] of tris) {
      if (x < Math.min(a![0], b![0], c![0]) || x > Math.max(a![0], b![0], c![0]) || z < Math.min(a![2], b![2], c![2]) || z > Math.max(a![2], b![2], c![2])) continue;
      const det = (b![0] - a![0]) * (c![2] - a![2]) - (c![0] - a![0]) * (b![2] - a![2]);
      if (Math.abs(det) < 1e-12) continue;
      const u = ((x - a![0]) * (c![2] - a![2]) - (c![0] - a![0]) * (z - a![2])) / det;
      const v = ((b![0] - a![0]) * (z - a![2]) - (x - a![0]) * (b![2] - a![2])) / det;
      if (u < -1e-5 || v < -1e-5 || u + v > 1 + 1e-5) continue;
      const y = a![1] + u * (b![1] - a![1]) + v * (c![1] - a![1]);
      if (best === undefined || y > best) best = y;
    }
    return best;
  };
  return { hemAt, at };
}

test("solo sleeper in a double bed gets two pillows and a duvet that rises only over the occupied side", () => {
  const solo: PlacedBed = { id: "jonas", at: [0, .31, .32], heading: 0, scale: .77,
    cover: { id: "jonas", edge: 1, length: 1.81, width: 1.35, height: .31, offset: .32 } };
  const plan: LinenPlan = { keeper: solo, berths: [solo], habit: "make", start: 452, replace: 562 };
  assert.equal(pillowCount(plan.berths), 2);
  const state = linenAt(plan, 180);
  const loads = weights(state, new Map([["jonas", bedMotion(solo.cover, "jonas", 180)]]), .709);
  const cases: number[][] = [], sheet: number[][] = [];
  pillows((x, y, z) => cases.push([x, y, z]), loads, 1.35, 0);
  drape((x, y, z) => sheet.push([x, y, z]), 1.35, state, loads, 0, false);
  const occupiedPillow = maxNear(cases, .32, .064), emptyPillow = maxNear(cases, -.32, .064);
  assert.ok(occupiedPillow < emptyPillow - .012, `occupied ${occupiedPillow} should sink below empty ${emptyPillow}`);
  const occupiedDuvet = maxNear(sheet, .32, .62), emptyDuvet = maxNear(sheet, -.32, .62);
  assert.ok(occupiedDuvet > .25 && occupiedDuvet > emptyDuvet + .2, `occupied (${occupiedDuvet}) vs empty (${emptyDuvet})`);
  assert.ok(emptyDuvet < .06, `empty side stays flat (${emptyDuvet})`);
});

test("splitFigures routes sleeping pilot residents to FlatPeople and awake adults and children to LibraryCrowd with street identity", () => {
  const bed = { side: 1, exit: 0, roll: 0, fold: 0, cover: { id: "b", edge: 1, length: 1.8, width: 1.35, height: .31, offset: .32 } };
  const mk = (id: string, child: boolean, indoors: boolean, sleeping: boolean, look: "person" | "robot" = "person"): BodyTraffic => ({
    at: [0, .3, 0], turn: [0, 1], scale: child ? .62 : .8, indoors, roomLight: indoors ? 4 : 0,
    body: { id, posture: sleeping ? "sleeping" : "standing", idle: true, ...(sleeping && { bed }), look: { look, child, scale: child ? .83 : 1.05 } },
  }) as unknown as BodyTraffic;
  const looks = Object.assign((id: string) => id === "hannah" ? "robot" : "person", {
    child: (id: string) => id === "jonas" || id === "mia",
  }) as unknown as LiveLooks;
  const items = [mk("jonas", true, true, true), mk("lukas", false, true, true), mk("mia", true, true, false), mk("hannah", false, true, true, "robot"), mk("outsider", false, false, false)];
  const { home, figures } = splitFigures(items, .42, looks, undefined, 0, undefined, data.persons);
  assert.ok(home);
  assert.deepEqual([...home.keys()].sort(), ["jonas", "lukas"]);
  assert.deepEqual(figures.map(f => f.id), ["mia", "outsider"]);
  assert.equal(figures[0]!.child, true);
  assert.equal(home.get("jonas")!.child, true);
  assert.equal(home.get("lukas")!.child, false);
  assert.equal(home.get("hannah"), undefined, "robot keeps robot identity");
  assert.equal(home.get("outsider"), undefined, "outdoor agent untouched");
  for (const id of ["jonas", "lukas"] as const) {
    const child = id === "jonas";
    assert.deepEqual(home.get(id)!.choice, choose(id, data.persons, undefined, undefined, child));
  }
  const mesh = {
    robotBodies: [
      { id: "jonas", at: [0, 0, 0], heading: 0, scale: .77 * .587, posture: "standing" },
      { id: "emre", at: [1, 0, 0], heading: 0, scale: .499, posture: "standing" },
    ],
    figures: new Map([["jonas", [[0, 1]]], ["emre", [[1, 2]]]]),
  };
  const off = roomFigures({ layers: [{ mesh, alpha: 1 }] } as never, looks, undefined, false);
  assert.deepEqual(off.figures.map(f => f.id), ["emre"], "outside pilot homes indoor children stay unchanged");
  const on = roomFigures({ layers: [{ mesh, alpha: 1 }] } as never, looks, undefined, true);
  assert.deepEqual(on.figures.map(f => f.id), ["jonas", "emre"], "pilot homes draw standing children and adults via LibraryCrowd");
  assert.equal(on.figures[0]!.child, true);
  assert.ok(Math.abs(on.figures[0]!.unit - .587 * .709) < .01, "child unit undoes .77 actor scale before CHILD sizing");
});

test("Floor 1 without a cooker keeps the exact room metre scale for Berlin residents", () => {
  const unit = .499;
  const bed: PlacedBed = { id: "mia", at: [0, .31 * unit, .32 * unit], heading: 0, scale: .77 * unit,
    cover: { id: "mia", edge: 1, length: 1.81 * unit, width: 1.35 * unit, height: .31 * unit, offset: .32 * unit } };
  const state = linenAt({ keeper: bed, berths: [bed], habit: "make", start: 452, replace: 562 }, 180);
  const noCooker: OpenFlat = { beds: [state], fixtures: [], near: true, residents: true };
  assert.ok(Math.abs(roomMetre(noCooker) - unit * .709) < .002);
});

test("all 9 Berlin pilot library bodies (adults, children, jackets, tie, hatted windbreaker) sleep with zero vertices above the duvet", async () => {
  const cases = [
    { id: "stefan-becker", libId: "shirt-light", child: false, solo: false, scale: 1, lookScale: .97, width: 1.86, unit: .587 },
    { id: "katrin-becker", libId: "delegate-6", child: false, solo: false, scale: 1, lookScale: .98, width: 1.86, unit: .587 },
    { id: "jonas-becker", libId: "berlin-m10-child", child: true, solo: true, scale: .83, lookScale: .73, width: 1.35, unit: .587 },
    { id: "lukas-hoffmann", libId: "windbreaker", child: false, solo: false, scale: 1, lookScale: .99, width: 1.86, unit: .499 },
    { id: "hannah-hoffmann", libId: "blazer-jeans", child: false, solo: false, scale: 1, lookScale: 1.02, width: 1.86, unit: .499 },
    { id: "mia-hoffmann", libId: "berlin-f01-child", child: true, solo: true, scale: .83, lookScale: .72, width: 1.35, unit: .499 },
    { id: "kemal-yilmaz", libId: "elder-tie", child: false, solo: false, scale: 1, lookScale: 1.01, width: 1.86, unit: .499 },
    { id: "aylin-yilmaz", libId: "jumper-white", child: false, solo: false, scale: 1, lookScale: .99, width: 1.86, unit: .499 },
    { id: "emre-yilmaz", libId: "jacket-dark", child: false, solo: true, scale: 1, lookScale: 1.38, width: 1.35, unit: .499 },
  ];
  assert.equal(isCovered("windbreaker"), true);
  const rest = restSkeleton("standing", measures), legs = restLegLength(rest);
  for (const tc of cases) {
    const raw = await readNear((await loadPeopleFile(fileOf(tc.libId)))!);
    const body = nearChild(tc.libId, raw, data.joints);
    const person = data.persons.find(p => p.id === tc.libId)!;
    const tall = person.sex === "m";
    const metrics = measureResident(tc.libId, body, tall);
    assert.equal(metrics.hatted, tc.libId === "windbreaker");
    const offset = tc.solo ? .32 : -.37;
    const bed: PlacedBed = { id: tc.id, at: [0, .31 * tc.unit, offset * tc.unit], heading: 0, scale: tc.scale * tc.unit,
      cover: { id: tc.id, edge: tc.solo ? 1 : -1, length: 1.81 * tc.unit, width: tc.width * tc.unit, height: .31 * tc.unit, offset: offset * tc.unit } };
    const berths: PlacedBed[] = tc.solo ? [bed] : [bed, { ...bed, id: "partner", at: [0, .31 * tc.unit, .37 * tc.unit], cover: { ...bed.cover, edge: 1, offset: .37 * tc.unit } }];
    const plan: LinenPlan = { keeper: bed, berths, habit: "make", start: 452, replace: 562 };
    const metre = tc.unit * .709, itemScale = tc.scale * tc.unit * tc.lookScale, bodyScale = tc.child ? CHILD : 1;
    const roster = new Map([[tc.id, { id: tc.id, child: tc.child, skin: [.7, .5, .4], hair: [.2, .15, .1], choice: { person, size: bodyScale, inks: [0, 0, 0, 0] } } as never]]);
    for (const minute of [180, 1415]) {
      const state = linenAt(plan, minute), sleep = bedMotion(bed.cover, tc.id, minute), frame = linenFrame(bed);
      const flat: OpenFlat = { beds: [state], fixtures: [], near: true, residents: true };
      const sleeps = new Map(berths.map(b => [b.id, bedMotion(b.cover, b.id, minute)]));
      const surface = sheetHeight(state, sleeps, metre);
      const pose = sleeperMatrices({ rest, measures } as never, sleep, itemScale, 0, bed.scale);
      const character = tuckedIn({ id: tc.id, character: "library:" + tc.libId, measures, rest, legs, pose, time: 0, blink: false, talk: 0 }, sleep);
      const item = { at: bed.at, turn: [1, 0], scale: itemScale, roomLight: 4, character } as unknown as TrafficItem;
      const [placed] = new FlatTasks().update(flat, [{ body: { id: tc.id, bed: sleep } } as unknown as BodyTraffic], [item], 0, roster);
      const bones = new Int16Array(67 * 8);
      const size = poseResident(bones, placed!.character as typeof character, tall, metrics, bodyScale) * itemScale;
      const [low, reach] = body.span, { places, joints, weights: wts } = body;
      let pokes = 0;
      for (let i = 0; i < places.length; i += 4) {
        let px = places[i]! / 65535 * reach + low, py = places[i + 1]! / 65535 * reach + low, pz = places[i + 2]! / 65535 * reach + low;
        const j0 = joints[i]! & 127;
        if (j0 === 61 || j0 === 64) {
          const toe = Math.max(0, Math.min(1, (pz - .04) / .15));
          px = Math.sign(px) * metrics.ankleX * (1 - (.86 - .19 * toe)) + px * (.86 - .19 * toe);
          pz *= .67; py = py * (1 - .28 * toe) + .011 * toe;
        }
        let vx = 0, vy = 0, vz = 0;
        for (let k = 0; k < 4; k++) {
          const w = wts[i + k]! / 255;
          if (!w) continue;
          const b = (joints[i + k]! & 127) * 8;
          const qx = bones[b]! / 32767, qy = bones[b + 1]! / 32767, qz = bones[b + 2]! / 32767, qw = bones[b + 3]! / 32767;
          const tx = bones[b + 4]! * 4 / 32767, ty = bones[b + 5]! * 4 / 32767, tz = bones[b + 6]! * 4 / 32767;
          const cx = 2 * (qy * pz - qz * py), cy = 2 * (qz * px - qx * pz), cz = 2 * (qx * py - qy * px);
          vx += w * (px + qw * cx + qy * cz - qz * cy + tx);
          vy += w * (py + qw * cy + qz * cx - qx * cz + ty);
          vz += w * (pz + qw * cz + qx * cy - qy * cx + tz);
        }
        const bx = (placed!.at[2]! - vx * size - frame.origin[2]) / tc.unit;
        const by = (placed!.at[1]! - bed.at[1] + vy * size) / tc.unit;
        const bz = (frame.origin[0] - placed!.at[0]! - vz * size) / tc.unit;
        if (bz < surface.hemAt(bx) + .01) continue;
        const sy = surface.at(bx, bz);
        if (sy !== undefined && (by - sy) * tc.unit / metre > .003) pokes++;
      }
      assert.equal(pokes, 0, `${tc.id} at ${minute}: ${pokes} vertices poked through duvet`);
    }
  }
}, 20000);

test("every Berlin and Amsterdam home has unique base bodies, matching ages, identical 03/08/13/20 identity, and visible hair in bed", async () => {
  setRenderLook("detailed");
  try {
    const rest = restSkeleton("standing", measures), legs = restLegLength(rest);
    const bedCover = { id: "b", edge: 1, length: 1.81, width: 1.86, height: .31, offset: .32 };
    const sleep = bedMotion(bedCover, "aylin-yilmaz", 180);
    const pose = sleeperMatrices({ rest, measures } as never, sleep, 1, 0, 1);

    // 1) Hair in bed across library bodies: crown clears pillow, head nods gently forward, hatted bodies keep dark/distinct hair, hair cards never painted into nightwear.
    for (const id of ["windbreaker", "jumper-white", "blazer-jeans", "berlin-m10-child", "berlin-f01-child", "jacket-dark", "denim-shirt", "hoodie-grey", "beanie-check", "scarf-olive", "worker-yellow"]) {
      const raw = await readNear((await loadPeopleFile(fileOf(id)))!);
      const body = nearChild(id, raw, data.joints);
      const person = data.persons.find(p => p.id === id)!;
      const tall = person.sex === "m", m = measureResident(id, body, tall);
      const draw = tuckedIn({ id, character: "library:" + id, measures, rest, legs, pose, time: 0, blink: true, talk: 0, metre: .709 }, sleep);
      const bones = new Int16Array(67 * 8);
      poseResident(bones, draw, tall, m, person.kind.includes("c") ? CHILD : 1);
      const o = 54 * 8, qx = bones[o]! / 32767, qy = bones[o + 1]! / 32767, qz = bones[o + 2]! / 32767, qw = bones[o + 3]! / 32767;
      const ql = Math.hypot(qx, qy, qz, qw) || 1;
      const nx = qx / ql, ny = qy / ql, nz = qz / ql, nw = qw / ql;
      // Crown (+Y in bind) lifts well above pillow (+Y in bed) and face (+Z in bind) pitches slightly toward feet (-Z).
      const crownY = 1 - 2 * (nx * nx + nz * nz);
      const faceY = 2 * (ny * nz - nw * nx), faceZ = 1 - 2 * (nx * nx + ny * ny);
      assert.ok(crownY > .14 && faceY > .9 && faceZ < -.10, `${id}: crownY ${crownY.toFixed(3)}, face (${faceY.toFixed(3)}, ${faceZ.toFixed(3)})`);
      if (m.hatted) {
        const fakeChoice = { person, inks: [0, 0, 0, 0] as const, carry: "none" as const, size: 1, offset: 0 };
        const bedHair = bedHairOf(fakeChoice, 0xa77d4a);
        const lum = .2126 * bedHair[0] + .7152 * bedHair[1] + .0722 * bedHair[2];
        assert.ok(lum <= .095, `${id}: hatted bed hair luminance ${lum.toFixed(3)} too bright (looks bald)`);
      }
      const mat = new RawShaderMaterial({ vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true), uniforms: {} });
      const mesh = new Mesh(new BufferGeometry(), mat);
      clothes(mesh, { value: 1 }, tall, { value: 0 }, { value: 1 }, { metrics: m, skin: [.4, .25, .18], hair: [.02, .015, .01], shirt: [.14, .21, .27], pant: [.1, .14, .2] });
      assert.ok(mat.fragmentShader.includes("inBed>.5 && vKind==0"), `${id}: night shirt must skip hair cards (vKind==2)`);
      assert.ok(mat.fragmentShader.includes("vKind==4 ? 1."), `${id}: closed eyelids must cover 100% of eyeballs (vKind==4)`);
      assert.ok(mat.fragmentShader.includes("*vInk[0]"), `${id}: closed eyelids must match post-tint face skin`);
      assert.ok(mat.vertexShader.includes("float colCap=") && mat.vertexShader.includes("float minZ="), `${id}: collar/tie/strap/backpack flattened in bed`);
      mat.dispose(); mesh.geometry.dispose();
    }

    // 2 & 3) Every home in Berlin (20) and Amsterdam (20): no duplicate base bodies, right age, identical identity at 03/08/13/20.
    for (const [city, raw] of [["berlin", berlinSociety()], ["amsterdam", amsterdamSociety()]] as const) {
      const society = { ...raw, bodyLooks: { mix: [{ look: "person" as const, share: 1 }] } };
      const looks = liveBodyLooks(society);
      const homes = society.teams.filter(t => t.groupType === "Household" || t.id.startsWith("home-"));
      assert.ok(homes.length >= 20, `${city} should have 20 households`);
      for (const h of homes) {
        const members = society.people.filter(p => p.teamIds?.includes(h.id));
        const seenBases = new Set<string>();
        for (const p of members) {
          const isChild = !!looks.child?.(p.id);
          assert.equal(isChild, p.householdRole === "child", `${city}/${h.id}/${p.id}: child flag must match householdRole`);
          const c = chooseHousehold(p.id, data.persons, looks, isChild);
          assert.equal(c.person.kind.includes("c"), isChild, `${city}/${h.id}/${p.id}: library body age must match child=${isChild}`);
          const base = fileOf(c.person.id);
          assert.ok(!seenBases.has(base), `${city}/${h.id}: duplicate base body ${base} for ${p.id}`);
          seenBases.add(base);
          if (p.id === "lukas-hoffmann") {
            const hCol = bedHairOf(c, personOf(p.id, false, looks.profile?.(p.id)).palette[1]!);
            assert.ok(hCol[0] < .05 && hCol[1] < .05 && hCol[2] < .05, `Lukas bed hair must stay dark brown-black, got ${hCol.join(",")}`);
          }
          // Check 03:00 (FlatPeople home), 08:00 (roomFigures), 13:00 (outdoor traffic), 20:00 (indoor seated traffic) all match 100%!
          const at03 = splitFigures([{ at: [0, .3, 0], turn: [0, 1], scale: .8, indoors: true, roomLight: 4,
            body: { id: p.id, posture: "sleeping", idle: true, bed: sleep, look: { look: "person", child: isChild, scale: isChild ? .77 : 1 } } } as unknown as BodyTraffic],
            .42, looks, undefined, 0, undefined, data.persons, undefined, data.persons).home?.get(p.id)?.choice;
          const at08 = roomFigures({ layers: [{ mesh: { robotBodies: [{ id: p.id, at: [0, 0, 0], heading: 0, scale: isChild ? .45 : .58, posture: "standing" }],
            figures: new Map([[p.id, [[0, 1]]]]) }, alpha: 1 }] } as never, looks, undefined, true, data.persons).figures[0]?.wears;
          const at13 = splitFigures([{ at: [0, 0, 0], turn: [1, 0], scale: .8, indoors: false, roomLight: 0,
            body: { id: p.id, posture: "standing", idle: false, look: { look: "person", child: isChild, scale: isChild ? .77 : 1 } } } as unknown as BodyTraffic],
            .42, looks, undefined, 0, undefined, undefined, undefined, data.persons).figures[0]?.wears;
          const at20 = splitFigures([{ at: [0, .3, 0], turn: [0, 1], scale: .8, indoors: true, roomLight: 4,
            body: { id: p.id, posture: "seated", idle: true, look: { look: "person", child: isChild, scale: isChild ? .77 : 1 } } } as unknown as BodyTraffic],
            .42, looks, undefined, 0, undefined, data.persons, undefined, data.persons).figures[0]?.wears;
          for (const [label, got] of [["03:00", at03], ["08:00", at08], ["13:00", at13], ["20:00", at20]] as const) {
            assert.ok(got, `${city}/${p.id} missing choice at ${label}`);
            assert.equal(got.person.id, c.person.id, `${city}/${p.id} body mismatch at ${label}`);
            assert.deepEqual(got.inks, c.inks, `${city}/${p.id} skin/hair/clothes ink mismatch at ${label}`);
            assert.equal(got.size, c.size, `${city}/${p.id} size mismatch at ${label}`);
          }
        }
      }
    }
  } finally { setRenderLook("current"); }
}, 20000);
