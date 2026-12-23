import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { parisSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { railFollower } from "../layout/city-rail-follow.ts";
import { resolveRealTransitStops } from "../layout/city-stop-real.ts";
import { resolveCityTransit } from "../layout/city-transit-hubs.ts";
import { plantTrees } from "../layout/city-tree-plan.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import {
  BIR_HAKEIM_PLATFORM_LIP_M, BIR_HAKEIM_TRACK_OFFSET_M, birHakeimLocalToWorld, PARIS_LINE6_WIDTH_M, worldToBirHakeimLocal,
} from "../layout/paris-bir-hakeim-track.ts";
import { BIR_HAKEIM_PLAN, onBirHakeimPlatform } from "../layout/paris-bir-hakeim-plan.ts";
import { noteLandmark } from "../../../shared/three/index.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { drawRailViaducts } from "./city-rail-viaduct.ts";
import {
  BIR_HAKEIM_HALL, birHakeimCrownWidth, birHakeimRailLine, drawParisBirHakeimStation, isParisBirHakeimPlatform, isParisBirHakeimViaductBlocker,
  parisBirHakeimFrameForTest,
} from "./station-place-paris.ts";
import { stationPlaceGlbDraws } from "./station-place-glb.ts";
import { TRANSIT_SETS, transitSetOf } from "./transit-sets.ts";
import { stationPlaceCrowdPoses } from "../view/station-place-crowd.ts";
import { placedFleet, stationHallTrains } from "../view/street-transit-consists.ts";

// A Line 6 train on its mapped rail `sM` metres along the hall, as the simulation hands it to the view.
function line6Pose(sM: number, along: 1 | -1) {
  const map = cityMap("paris"), f = parisBirHakeimFrameForTest(map)!;
  const [x, z] = birHakeimLocalToWorld(f, 0, along * 1.6);
  const p = railFollower(map, "metro").walk(x, z, along * f.ux, along * f.uz, along * sM / CITY_UNIT);
  return {
    id: "m6-test", service: "line-m6", mode: "subway", vehicleModel: "ratp-metro",
    at: [p.x, cityRailElevation(map).trackYAt(p.x, p.z), p.z] as [number, number, number], heading: Math.atan2(p.dz, p.dx),
  };
}

async function loadParisGlbMeshes() {
  await MeshoptDecoder.ready;
  const raw = readFileSync(new URL("../../../shared/three/landmarks/paris-bir-hakeim-near.glb", import.meta.url));
  const jLen = raw.readUInt32LE(12);
  const jObj = JSON.parse(raw.subarray(20, 20 + jLen).toString("utf8")) as Record<string, unknown>;
  delete jObj["images"];
  delete jObj["textures"];
  if (Array.isArray(jObj["materials"])) {
    for (const m of jObj["materials"] as Record<string, unknown>[]) {
      const pbr = m["pbrMetallicRoughness"] as Record<string, unknown> | undefined;
      if (pbr) { delete pbr["baseColorTexture"]; delete pbr["metallicRoughnessTexture"]; }
      delete m["normalTexture"]; delete m["occlusionTexture"]; delete m["emissiveTexture"];
    }
  }
  let jBuf = Buffer.from(JSON.stringify(jObj), "utf8");
  const pad = (4 - (jBuf.length % 4)) % 4;
  if (pad) jBuf = Buffer.concat([jBuf, Buffer.alloc(pad, 0x20)]);
  const binChunk = raw.subarray(20 + jLen);
  const hdr = Buffer.alloc(20);
  raw.copy(hdr, 0, 0, 12);
  hdr.writeUInt32LE(20 + jBuf.length + binChunk.length, 8);
  hdr.writeUInt32LE(jBuf.length, 12);
  hdr.write("JSON", 16, "ascii");
  const clean = Buffer.concat([hdr, jBuf, binChunk]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(clean.buffer.slice(clean.byteOffset, clean.byteOffset + clean.byteLength), "");
  gltf.scene.updateMatrixWorld(true);
  const meshes: { name: string; verts: [number, number, number][]; index: number[]; uv: number[] }[] = [];
  const tmp = new Vector3();
  gltf.scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat?.name?.includes("__Lm")) return;
    const pos = obj.geometry.getAttribute("position");
    const verts: [number, number, number][] = [];
    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      verts.push([tmp.x, tmp.y, tmp.z]); // glTF Y-up: x=s, y=h, z=t
    }
    const map = obj.geometry.getAttribute("uv"), uv = verts.map((_, i) => map ? map.getX(i) : 0);
    meshes.push({ name: obj.name, verts, uv, index: [...(obj.geometry.index?.array ?? verts.keys())] });
  });
  return meshes;
}

describe("Paris Bir-Hakeim station architecture", () => {
  it("loads zero GLBs in Default and Pixel looks and activates Cycles hall only in Detailed look", () => {
    const map = cityMap("paris");
    const frame = parisBirHakeimFrameForTest(map);
    assert.ok(frame, "Paris map must resolve Bir-Hakeim station frame");
    assert.equal(frame.covers.length, 2, "Bir-Hakeim must match both mapped elevated side platforms");
    assert.ok(frame.halfLenM >= 35 && frame.halfLenM <= 42, `expected ~41 m half-length, got ${frame.halfLenM.toFixed(1)}`);

    for (const nonDetailed of ["current", "pixel"] as const) {
      pinLook(nonDetailed);
      assert.equal(stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 }).length, 0, `${nonDetailed} look must load 0 station GLBs`);
      assert.equal(isParisBirHakeimPlatform(map, frame.covers[0]!), false);
      assert.equal(stationPlaceCrowdPoses(map, 10, 5, 1).length, 0);
      assert.equal(transitSetOf("paris", "ratp-metro", "subway", 1), undefined);
    }

    pinLook("detailed");
    try {
      for (const c of frame.covers) assert.equal(isParisBirHakeimPlatform(map, c), true);
      const metro = transitSetOf("paris", "ratp-metro", "subway", 1);
      assert.ok(metro, "Detailed Paris must use real 2.44 m Line 6 consist");
      assert.equal(metro.set.width, PARIS_LINE6_WIDTH_M);
      assert.equal(TRANSIT_SETS["ratp-metro"].width, 2.44);

      const blockers = map.buildings.filter((b) => isParisBirHakeimViaductBlocker(map, b));
      assert.ok(blockers.length >= 2);

      const sink = new BackdropSink();
      drawParisBirHakeimStation(sink, map, frame.covers[0]!);
      assert.equal(sink.floats / 6, 6);
      const sink2 = new BackdropSink();
      drawParisBirHakeimStation(sink2, map, frame.covers[1]!);
      assert.equal(sink2.floats, 0);

      const nearDraws = stationPlaceGlbDraws(map, { center: [frame.cx, frame.platY, frame.cz], w: 1280 });
      assert.equal(nearDraws.length, 1);
      assert.equal(nearDraws[0]!.id, "paris-bir-hakeim-near");
      assert.equal(existsSync(new URL("../../../shared/three/landmarks/paris-bir-hakeim-near.glb", import.meta.url)), true);
      assert.equal(stationPlaceGlbDraws(map, { center: [frame.cx + 500, frame.platY, frame.cz + 500], w: 1280 }).length, 0);

      for (const other of ["berlin", "florence", "rome", "tokyo", "new-york", "buenos-aires-almagro"] as const) {
        assert.equal(stationPlaceGlbDraws(cityMap(other), { center: [0, 0, 0], w: 1280 }).length, 0, `${other} must load zero station GLBs`);
      }
    } finally {
      pinLook(null);
    }
  });

  it("runs live trains exactly on both rail axes in the hall, stops them inside it and leaves other looks alone", () => {
    const map = cityMap("paris"), f = parisBirHakeimFrameForTest(map)!;
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      const poses = [line6Pose(f.stopM, 1)];
      assert.equal(stationHallTrains(poses, map), poses, `${look} look must keep the simulated poses`);
    }
    pinLook("detailed");
    try {
      for (const along of [1, -1] as const) {
        let last: number | undefined, lastT: number | undefined;
        for (let step = 0; step <= 260; step++) {
          const s = along * (step * 2 - 260) + f.stopM, [pose] = stationHallTrains([line6Pose(s, along)], map);
          const [drawnS, drawnT] = worldToBirHakeimLocal(f, pose!.at[0], pose!.at[2]);
          assert.ok(Math.abs(pose!.at[1] - f.trackY) < 0.01 || Math.abs(drawnS) > f.halfLenM, `wheels off the rails at s=${drawnS.toFixed(1)}`);
          if (last !== undefined) {
            const run = (drawnS - last) * along;
            assert.ok(run > 0.9 && run < 3.2, `train jumps ${run.toFixed(2)} m for 2 m at s=${s.toFixed(1)}`);
            assert.ok(Math.abs(drawnT - lastT!) < 0.35, `train jumps sideways at s=${drawnS.toFixed(1)}`);
          }
          last = drawnS; lastT = drawnT;
          for (const car of placedFleet(pose!, "paris", map)!.cars) {
            const [cs, ct] = worldToBirHakeimLocal(f, car.at[0]!, car.at[2]!);
            if (Math.abs(cs) > f.halfLenM - 7.55) continue;
            assert.ok(Math.abs(ct - along * BIR_HAKEIM_TRACK_OFFSET_M) < 0.01, `car off its rails at s=${cs.toFixed(1)}: t=${ct.toFixed(3)}`);
          }
        }
        const [stopped] = stationHallTrains([line6Pose(f.stopM, along)], map), { cars, set } = placedFleet(stopped!, "paris", map)!;
        assert.equal(cars.length, 5);
        for (const car of cars) {
          const end = Math.abs(worldToBirHakeimLocal(f, car.at[0]!, car.at[2]!)[0]) + set.middle / 2;
          assert.ok(end < f.halfLenM, `stopped car reaches ${end.toFixed(1)} m, past the platform end`);
        }
        const step = f.platY * CITY_UNIT - (stopped!.at[1] * CITY_UNIT + set.floor);
        assert.ok(Math.abs(step) < 0.08, `train floor is ${step.toFixed(2)} m off the platform`);
      }
    } finally {
      pinLook(null);
    }
  });

  it("bends the mapped rails to meet the hall rails at both gables and leaves the hall itself to its model", () => {
    const map = cityMap("paris"), f = parisBirHakeimFrameForTest(map)!, metros = map.rails.filter((r) => r.kind === "metro");
    const bent = () => metros.flatMap((r) => birHakeimRailLine(map, { points: r.points, at: r.points.map((_, i) => i) }, [...r.points.keys()].slice(0, -1)) ?? []);
    pinLook("current");
    assert.equal(bent().length, 0, "Default look must keep the mapped rails");
    pinLook("detailed");
    try {
      const rails = bent();
      assert.equal(rails.length, 2, "both Line 6 rails run through the hall");
      const gables = rails.flatMap(({ line, segments }) => segments.flatMap((i) => [line.points[i]!, line.points[i + 1]!]))
        .map((p) => worldToBirHakeimLocal(f, p[0], p[1])).filter(([s]) => Math.abs(s) < f.halfLenM + 0.01);
      for (const [s] of gables) assert.ok(Math.abs(s) > f.halfLenM - 0.01, `mapped rail drawn inside the hall at s=${s.toFixed(1)}`);
      const ends = new Set(gables.map(([s, t]) => `${Math.sign(s)}:${t.toFixed(2)}`));
      assert.deepEqual([...ends].sort(), ["-1:-1.60", "-1:1.60", "1:-1.60", "1:1.60"]);

      // No parapet of the viaduct stands in the way of a train where the rails leave the hall.
      const deck = new BackdropSink(1 << 20, "paris"), box = 160 / CITY_UNIT;
      const near = map.rails.flatMap((r, i) => r.kind === "metro" && r.points.some(([x, z]) => Math.hypot(x - f.cx, z - f.cz) < box) ? [i] : []);
      drawRailViaducts(deck, map, near, [], new DetailIndex(map));
      let seen = 0;
      for (let i = 0; i < deck.floats; i += 6) {
        const x = deck.data[i]!, z = deck.data[i + 2]!, [s, t] = worldToBirHakeimLocal(f, x, z);
        if (Math.abs(s) > f.halfLenM + 60 || Math.abs(t) > 12) continue;
        seen++;
        if (deck.data[i + 1]! < f.trackY) continue;
        const away = Math.min(...rails.flatMap(({ line }) => line.points.slice(1).map((b, k) => projectOnSegment([x, z], line.points[k]!, b).distance))) * CITY_UNIT;
        assert.ok(away > PARIS_LINE6_WIDTH_M / 2, `a wall stands ${away.toFixed(2)} m from a rail axis at s=${s.toFixed(1)}, t=${t.toFixed(1)}`);
      }
      assert.ok(seen > 40, "the viaduct outside the hall was drawn");
    } finally {
      pinLook(null);
    }
  });

  it("has zero baked train, zero GLB vertices inside moving 2.44 m trains, 5-10 cm platform gap, viaduct columns and cut-in stairs", async () => {
    const meshes = await loadParisGlbMeshes();
    const names = new Set(meshes.map((m) => m.name));
    assert.ok([...names].every((n) => !n.startsWith("BH_Train")), "no static baked train allowed in Bir-Hakeim GLB");
    assert.equal(names.has("BH_LiftGreen"), false, "hollow lift box must not exist");
    assert.ok(names.has("BH_ViaductSteel") && names.has("BH_ViaductPlinths"), "viaduct columns and plinths required under hall");
    assert.ok(names.has("BH_StairSteps") && names.has("BH_GallerySteps"), "stairs lead from the platforms down to the street");
    assert.ok(names.has("BH_ExteriorWalls") && names.has("BH_RoofZinc"), "authentic exterior walls and grey zinc roof required");

    // Verify 0 GLB vertices inside the moving 2.44 m train body on BOTH tracks over the entire hall length.
    const halfTrainW = PARIS_LINE6_WIDTH_M / 2; // 1.22 m
    const railTopH = Math.max(...meshes.find((m) => m.name === "BH_RailTops")!.verts.map(([, h]) => h));
    const frame = parisBirHakeimFrameForTest(cityMap("paris"))!;
    assert.ok(Math.abs(railTopH - (frame.trackY - frame.platY) * CITY_UNIT) < 0.02, `rail heads at ${railTopH.toFixed(3)} m miss the live wheels`);
    const trainHMin = railTopH + 0.02;
    const trainHMax = railTopH + 3.60;
    const intruding: string[] = [];
    for (const m of meshes) {
      if (m.name === "BH_Ballast" || m.name === "BH_Sleepers" || m.name === "BH_RailWebs" || m.name === "BH_RailTops" || m.name === "BH_TireTracks") continue;
      for (const [s, h, t] of m.verts) {
        if (Math.abs(s) > 41.2 || h < trainHMin || h > trainHMax) continue;
        for (const trackT of [-BIR_HAKEIM_TRACK_OFFSET_M, BIR_HAKEIM_TRACK_OFFSET_M]) {
          if (Math.abs(t - trackT) < halfTrainW) {
            intruding.push(`${m.name}@(${s.toFixed(2)},${h.toFixed(2)},${t.toFixed(2)})`);
            break;
          }
        }
      }
    }
    assert.deepEqual(intruding.slice(0, 10), [], `GLB vertices intrude into moving 2.44 m train body (${intruding.length} hits)`);

    // Verify platform coping lip leaves 5 to 10 cm (0.05..0.10 m) to the 2.44 m train on both platform sides.
    const coping = meshes.find((m) => m.name === "BH_Coping")!;
    for (const side of [-1, 1] as const) {
      const innerEdge = Math.min(...coping.verts.filter(([, , t]) => t * side > 0).map(([, , t]) => Math.abs(t)));
      const gapM = innerEdge - (BIR_HAKEIM_TRACK_OFFSET_M + halfTrainW);
      assert.ok(gapM >= 0.05 && gapM <= 0.10, `side ${side} platform gap ${gapM.toFixed(3)} m must be 0.05..0.10 m (edge=${innerEdge.toFixed(3)})`);
      assert.ok(Math.abs(innerEdge - BIR_HAKEIM_PLATFORM_LIP_M) < 0.01);
    }

    // Pillars stand on the street, and so do the flights inside the hall and the last stair of the galleries.
    const { street, up, down, top, foot } = BIR_HAKEIM_PLAN.flight, mesh = (name: string) => meshes.find((m) => m.name === name)!;
    for (const name of ["BH_ViaductPlinths", "BH_StairSteps", "BH_GallerySteps"]) {
      const low = Math.min(...mesh(name).verts.map(([, h]) => h));
      assert.ok(Math.abs(low - street) < 0.3, `${name} ends ${(low - street).toFixed(2)} m from the street`);
    }
    const covers = ({ verts, index }: (typeof meshes)[number], s: number, t: number): boolean => {
      for (let i = 0; i + 2 < index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => verts[index[i + k]!]!) as [number, number, number][];
        const side = (p: number[], q: number[]) => (q[0]! - p[0]!) * (t - p[2]!) - (q[2]! - p[2]!) * (s - p[0]!);
        const d = [side(a!, b!), side(b!, c!), side(c!, a!)];
        if (d.every((v) => v > 1e-6) || d.every((v) => v < -1e-6)) return true;
      }
      return false;
    };
    // The galleries and their last stair leave the mapped entrance of the next station free.
    const map = cityMap("paris"), stop = resolveRealTransitStops(map, resolveCityTransit(parisSociety())!, 1).stops
      .find(({ key }) => key === "@station/train/entrance-champ-de-mars-tour-eiffel")!;
    const [inS, inT] = worldToBirHakeimLocal(frame, stop.placement.center[0], stop.placement.center[1]);
    const [wide, deep] = [stop.placement.box.halfU * CITY_UNIT, stop.placement.box.frontV * CITY_UNIT];
    for (const m of meshes.filter(({ name }) => /^BH_Gallery(Steps|Base|Bars)/.test(name))) {
      const hits = m.verts.filter(([s, h, t]) => h < street + 2.4 && Math.abs(s - inS) < wide && Math.abs(t - inT) < deep);
      assert.equal(hits.length, 0, `${m.name} stands in the entrance of the next station`);
    }
    // Every sheet of the zinc roof faces the sky: one that faces down stays black from above.
    const { verts: sheet, index: tri } = mesh("BH_RoofZinc");
    for (let i = 0; i < tri.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => sheet[tri[i + k]!]!) as [number, number, number][];
      const up = (b![2] - a![2]) * (c![0] - a![0]) - (b![0] - a![0]) * (c![2] - a![2]);
      assert.ok(up > -0.5, `a roof sheet at s=${a![0].toFixed(1)} faces down`);
    }
    // The model keeps the plan people walk by: open wells with both flights in them, and floor under everyone else.
    const floor = mesh("BH_Asphalt"), { well, benches } = BIR_HAKEIM_PLAN;
    for (const side of [1, -1]) {
      for (const s of [well.s0 + 0.2, 21.03, well.s1 - 0.2]) for (const t of [well.t0 + 0.2, 5.73, well.t1 - 0.2])
        assert.equal(covers(floor, s, side * t), false, `floor covers the stairs at s=${s}, t=${side * t}`);
      for (const s of [top + 1.03, 24.03, foot - 1.03]) {
        assert.ok(covers(mesh("BH_StairSteps"), s, side * down), `no stair under a rider at s=${s}`);
        assert.ok(covers(mesh("BH_EscalatorSteps"), s, side * up), `no escalator under a rider at s=${s}`);
      }
      for (const at of benches.at) assert.ok(covers(mesh("BH_ShellSeats"), at - 0.475, side * benches.seat), `no seat at s=${at}`);
    }
    for (let s = -40.93; s < 41; s += 1.37) for (let t = -6.71; t < 6.8; t += 0.31)
      if (onBirHakeimPlatform(s, t, 0.02) && Math.abs(t) > 4.2) assert.ok(covers(floor, s, t), `no floor at s=${s.toFixed(1)}, t=${t.toFixed(1)}`);

    // Every poster faces the tracks and reads from left to right (u grows to the reader's right).
    const posters = meshes.filter((m) => m.name.startsWith("BH_Poster_"));
    assert.equal(posters.length, 5, "four different posters and the picture under the name signs hang in the hall");
    for (const { name, verts, index, uv } of posters) for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index[i + k]!) as [number, number, number], side = Math.sign(verts[a]![2]);
      const [ax, ay] = verts[a]!, facing = (verts[b]![0] - ax) * (verts[c]![1] - ay) - (verts[b]![1] - ay) * (verts[c]![0] - ax);
      assert.ok(facing * side < 0, `${name} turns its back to the platform`);
      const wide = [[a, b], [b, c], [c, a]].find(([p, q]) => Math.abs(verts[p!]![0] - verts[q!]![0]) > 1)!;
      const run = verts[wide[1]!]![0] - verts[wide[0]!]![0], grows = uv[wide[1]!]! - uv[wide[0]!]!;
      assert.ok(run * grows * side < 0, `${name} is mirrored`);
    }

    // Read from the platform, "Bir-Hakeim" starts with its tall B on the left and ends with its low m.
    for (const m of meshes.filter((mesh) => mesh.name.startsWith("BH_SignTxt_Main"))) {
      const left = m.verts[0]![2] > 0 ? -1 : 1, xs = m.verts.map(([s]) => s * left), lo = Math.min(...xs), hi = Math.max(...xs);
      const top = (from: number, to: number): number => Math.max(...m.verts.filter((_, i) => xs[i]! >= from && xs[i]! <= to).map(([, h]) => h));
      assert.ok(top(lo, lo + 0.08) > top(hi - 0.08, hi) + 0.02, `${m.name} reads backwards`);
    }
  });

  it("keeps the street trees off the trains, in the detailed look only", () => {
    const map = cityMap("paris"), f = parisBirHakeimFrameForTest(map)!, trees = plantTrees(map);
    const near = trees.filter((tree) => {
      const [s, t] = worldToBirHakeimLocal(f, tree.x, tree.z);
      return Math.abs(s) < f.halfLenM + 80 && Math.abs(t) < 12;
    });
    assert.ok(near.length > 10);
    for (const tree of near) assert.equal(birHakeimCrownWidth(map, tree), tree.width);
    pinLook("detailed");
    try {
      for (const tree of near) {
        const t = Math.abs(worldToBirHakeimLocal(f, tree.x, tree.z)[1]), radius = birHakeimCrownWidth(map, tree) * tree.height * CITY_UNIT / 2;
        assert.ok(t - radius >= 3.39, `a crown reaches ${(t - radius).toFixed(2)} m from the middle of the tracks`);
      }
    } finally {
      pinLook(null);
    }
  });

  it("keeps all platform commuters clear of tracks, stair cutouts, benches and each other", () => {
    const map = cityMap("paris");
    const f = parisBirHakeimFrameForTest(map)!;
    pinLook("detailed");
    try {
      noteLandmark(BIR_HAKEIM_HALL, "ready");
      for (const tSec of [0, 30, 90, 210, 480, 900]) {
        const crowd = stationPlaceCrowdPoses(map, tSec, 1, 1);
        assert.ok(crowd.length >= 40, `only ${crowd.length} people wait in the hall`);
        for (let i = 0; i < crowd.length; i++) {
          const [s, t] = worldToBirHakeimLocal(f, crowd[i]!.at?.[0] ?? 0, crowd[i]!.at?.[2] ?? 0);
          if (crowd[i]!.posture === "seated") assert.ok(Math.abs(Math.abs(t) - BIR_HAKEIM_PLAN.benches.seat) < 0.01);
          else assert.ok(onBirHakeimPlatform(s, t), `${crowd[i]!.id} stands off the free floor at (${s.toFixed(2)}, ${t.toFixed(2)})`);
          for (let j = i + 1; j < crowd.length; j++) {
            const [s2, t2] = worldToBirHakeimLocal(f, crowd[j]!.at?.[0] ?? 0, crowd[j]!.at?.[2] ?? 0);
            assert.ok(Math.hypot(s - s2, t - t2) >= 0.70, `commuters overlap at t=${tSec}`);
          }
        }
      }
    } finally {
      noteLandmark(BIR_HAKEIM_HALL, "loading");
      pinLook(null);
    }
  });
});
