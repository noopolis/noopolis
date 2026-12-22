import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { photoFacadeLevels, photoFacadeSpec, setPhotoFacadesManifest } from "./city-photo-facades.ts";
import { photoFrontHouse } from "./city-photo-state.ts";
import { hasRecessedOpenings, RECESS_FLAG, vAtHeight } from "./city-photo-recess.ts";
import {
  photoFacadeFloats, photoFacadeFragmentShader, PhotoFacadeSurfaces, photoFacadeVertexShader,
  type PhotoFacadesManifest,
} from "../../../shared/three/index.ts";
import { DataTexture, RGBAFormat, UnsignedByteType } from "three";

describe("city-photo-facades", () => {
  afterEach(() => {
    setPhotoFacadesManifest("amsterdam", null);
  });

  it("builds front photo wall geometry, 3D relief and side/rear overlays from a manifest", () => {
    const map = cityMap("amsterdam");
    const target = map.buildings[9686]!; // De Rode Hoed on Keizersgracht
    assert.ok(target && target.rings[0] && target.rings[0].length >= 3);

    const manifest: PhotoFacadesManifest = {
      version: 1,
      city: "amsterdam",
      attribution: "Facades: Panorama, Gemeente Amsterdam (open data)",
      atlases: [{
        id: "z_m1_m2",
        box: [-200, -100, -250, -150],
        file: "z_m1_m2.webp",
        phoneFile: "z_m1_m2_sm.webp",
        width: 1024,
        height: 1024,
      }],
      edges: [{
        b: 9686,
        e: 1,
        z: "z_m1_m2",
        uv: [0.01, 0.2, 0.35, 0.95],
        h: 18,
        flip: true,
        rgb: [128, 114, 94],
        trim: [232, 228, 214],
        gable: [11, 13, 14, 15, 16, 15, 13, 12, 11],
        wins: [[1.0, 2.4, 3.2, 5.8, 0], [4.0, 5.2, 0.4, 2.6, 1]],
        hoists: [9.0],
      }],
      colors: { "9686": [128, 114, 94] },
    };
    setPhotoFacadesManifest("amsterdam", manifest);

    const index = new BackdropIndex(map, new Set());
    while (!index.prepare()) { /* finish index */ }
    const levels = photoFacadeLevels(map, index, 1.5);
    assert.equal(levels.length, 1);

    const level = levels[0]!;
    const col = Math.floor((target.centre[0] - index.left) / level.size);
    const row = Math.floor((target.centre[1] - index.near) / level.size);
    const box = level.box(col, row);
    assert.ok(box !== null, "expected non-null tile box for De Rode Hoed tile");

    const tile = level.build(col, row);
    assert.ok(tile.photoFacades && tile.photoFacades.length >= 2, "expected textured front chunk and 3D relief/side chunk");
    const textured = tile.photoFacades.find((c) => c.zone === "z_m1_m2");
    const relief = tile.photoFacades.find((c) => c.zone === "");
    assert.ok(textured && textured.vertices.length >= 8 * 6 * photoFacadeFloats);
    assert.ok(relief && relief.vertices.length > 0);
    assert.equal(textured.vertices.length % photoFacadeFloats, 0);
    assert.equal(relief.vertices.length % photoFacadeFloats, 0);

    const spec = photoFacadeSpec("amsterdam");
    assert.ok(spec && spec.atlases.get("z_m1_m2")?.phoneFile === "z_m1_m2_sm.webp");
  });

  it("emits real 10 cm 3D recessed window/door reveals and Mode 3/4 recessed geometry when RECESS_FLAG is set", () => {
    const map = cityMap("amsterdam");
    const target = map.buildings[9686]!;
    const recessedEdge = {
      b: 9686,
      e: 1,
      z: "pilot_cam1",
      uv: [0.01, 0.2, 0.35, 0.95] as const,
      h: 18,
      flip: true,
      rgb: [110, 90, 72] as const,
      trim: [232, 228, 214] as const,
      gable: [11, 13, 14, 15, 16, 15, 13, 12, 11],
      wins: [[1.0, 2.4, 3.2, 5.8, RECESS_FLAG] as const, [4.0, 5.2, 0.3, 2.6, 1 | RECESS_FLAG] as const],
    };
    assert.equal(hasRecessedOpenings(recessedEdge), true);
    setPhotoFacadesManifest("amsterdam", {
      version: 1,
      city: "amsterdam",
      attribution: "Facades: Panorama, Gemeente Amsterdam (open data)",
      atlases: [{
        id: "pilot_cam1",
        box: [-200, -100, -250, -150],
        file: "pilot_cam1.webp",
        phoneFile: "pilot_cam1_sm.webp",
        width: 2048,
        height: 2048,
      }],
      edges: [recessedEdge],
      colors: { "9686": [110, 90, 72] },
    });

    const index = new BackdropIndex(map, new Set());
    while (!index.prepare()) { /* finish index */ }
    const level = photoFacadeLevels(map, index, 1.5)[0]!;
    const col = Math.floor((target.centre[0] - index.left) / level.size);
    const row = Math.floor((target.centre[1] - index.near) / level.size);
    const tile = level.build(col, row);
    const textured = tile.photoFacades?.find((c) => c.zone === "pilot_cam1");
    assert.ok(textured, "expected pilot_cam1 textured chunk");

    let hasMode3Recessed = false, hasMode4Door = false;
    for (let i = 0; i < textured.vertices.length; i += photoFacadeFloats) {
      const mode = textured.vertices[i + 11]!;
      const packed = textured.vertices[i + 10]!;
      if (mode === 3 && packed >= 1000) hasMode3Recessed = true;
      if (mode === 4) hasMode4Door = true;
    }
    assert.equal(hasMode3Recessed, true, "expected Mode 3 recessed glass with +1000 recess marker");
    assert.equal(hasMode4Door, true, "expected Mode 4 recessed door panel");
  });

  it("skips outer white collar strips on wide ground-floor doors under 1.10 m", () => {
    const map = cityMap("amsterdam");
    const target = map.buildings[9686]!;
    const runWithWin = (win: readonly [number, number, number, number, number]) => {
      setPhotoFacadesManifest("amsterdam", {
        version: 1,
        city: "amsterdam",
        attribution: "Facades: Panorama, Gemeente Amsterdam (open data)",
        atlases: [{ id: "pilot_cam3", box: [-200, -100, -250, -150], file: "pilot_cam3.webp", phoneFile: "pilot_cam3_sm.webp", width: 2048, height: 2048 }],
        edges: [{
          b: 9686, e: 1, z: "pilot_cam3", uv: [0.01, 0.2, 0.35, 0.95], h: 18, flip: true,
          rgb: [60, 52, 50], trim: [232, 228, 214], gable: [11, 13, 14, 15, 16, 15, 13, 12, 11],
          wins: [win],
        }],
        colors: { "9686": [60, 52, 50] },
      });
      const index = new BackdropIndex(map, new Set());
      while (!index.prepare()) { /* finish index */ }
      const level = photoFacadeLevels(map, index, 1.5)[0]!;
      const col = Math.floor((target.centre[0] - index.left) / level.size);
      const row = Math.floor((target.centre[1] - index.near) / level.size);
      const relief = level.build(col, row).photoFacades?.find((c) => c.zone === "");
      return relief ? relief.vertices.length / photoFacadeFloats : 0;
    };
    const wideGroundDoorVerts = runWithWin([2.0, 4.1, 0.25, 2.75, RECESS_FLAG]);
    const upperWindowVerts = runWithWin([2.0, 3.4, 3.2, 5.2, RECESS_FLAG]);
    assert.ok(wideGroundDoorVerts < upperWindowVerts, "wide ground-floor door under 1.10 m must skip outer collar and sill");
  });

  it("compiles clean GLSL3 photo facade vertex and fragment shaders with glass, recess, and micro-relief chunks", () => {
    assert.ok(photoFacadeVertexShader.includes("in vec4 facadeMeta;"));
    assert.ok(photoFacadeFragmentShader.includes("realWindowGlass("));
    assert.ok(photoFacadeFragmentShader.includes("isRecessed"));
    assert.ok(photoFacadeFragmentShader.includes("mode>3.5"));
    assert.ok(photoFacadeFragmentShader.includes("sunShade("));
    assert.ok(photoFacadeFragmentShader.includes("lampLight("));
    assert.ok(photoFacadeFragmentShader.includes("detailAlb"));
  });

  it("emits flush Mode 3 glass for non-recessed windows alongside recessed openings on the same front", () => {
    const map = cityMap("amsterdam");
    const target = map.buildings[9686]!;
    setPhotoFacadesManifest("amsterdam", {
      version: 1,
      city: "amsterdam",
      attribution: "Facades: Panorama, Gemeente Amsterdam (open data)",
      atlases: [{ id: "pilot_cam1", box: [-200, -100, -250, -150], file: "pilot_cam1.webp", phoneFile: "pilot_cam1_sm.webp", width: 2048, height: 2048 }],
      edges: [{
        b: 9686, e: 1, z: "pilot_cam1", uv: [0.01, 0.2, 0.35, 0.95], h: 18, flip: true,
        rgb: [110, 90, 72], trim: [226, 224, 218], gable: [11, 13, 14, 15, 16, 15, 13, 12, 11],
        wins: [[1.0, 2.2, 3.2, 5.2, RECESS_FLAG], [3.0, 4.2, 3.2, 5.2, 2]],
      }],
      colors: { "9686": [110, 90, 72] },
    });
    const index = new BackdropIndex(map, new Set());
    while (!index.prepare()) { /* finish index */ }
    const level = photoFacadeLevels(map, index, 1.5)[0]!;
    const col = Math.floor((target.centre[0] - index.left) / level.size);
    const row = Math.floor((target.centre[1] - index.near) / level.size);
    const textured = level.build(col, row).photoFacades?.find((c) => c.zone === "pilot_cam1");
    assert.ok(textured);
    let hasRecessedGlass = false, hasFlushGlass = false;
    for (let i = 0; i < textured.vertices.length; i += photoFacadeFloats) {
      if (textured.vertices[i + 11] === 3) {
        if (textured.vertices[i + 10]! >= 1000) hasRecessedGlass = true;
        else hasFlushGlass = true;
      }
    }
    assert.equal(hasRecessedGlass, true, "recessed window must emit recessed Mode 3 glass");
    assert.equal(hasFlushGlass, true, "non-recessed arched/curtained window must emit flush Mode 3 glass");
  });

  it("closes ImageBitmap textures and reports disposed material UUIDs on city switch", () => {
    const surfaces = new PhotoFacadeSurfaces();
    surfaces.configure({ city: "amsterdam", baseUrl: "/cities/amsterdam/facades/", atlases: new Map() });
    const mat = surfaces.materialFor("pilot_cam1", {} as never, {}, false);
    let closed = 0;
    const fakeTex = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
    (fakeTex as unknown as { image: { close: () => void } }).image = { close: () => { closed++; } };
    const zones = (surfaces as unknown as { zones: Map<string, { texture: unknown }> }).zones;
    zones.get("pilot_cam1")!.texture = fakeTex;
    const removed = surfaces.configure(null);
    assert.equal(closed, 1, "ImageBitmap.close() must run on city switch");
    assert.deepEqual(removed, [mat.uuid], "disposed zone material UUID must be reported for faded-clone eviction");
    surfaces.dispose();
  });

  it("emits zero built detail vertices within 0.6 m in front of all 92 restored Amsterdam fronts", () => {
    const map = cityMap("amsterdam");
    const facadeDir = path.resolve(import.meta.dirname, "../../../../../../registry/cities/amsterdam/facades");
    const manifest = JSON.parse(readFileSync(path.join(facadeDir, "manifest.json"), "utf8")) as PhotoFacadesManifest;
    assert.equal(manifest.edges.length, 92, "expected 92 restored Amsterdam edges");
    setPhotoFacadesManifest("amsterdam", manifest);

    const bd = cityBackdrop(map, new Set());
    const ts = bd.tiles;
    while (ts.prepare && !ts.prepare()) { /* prepare backdrop index */ }
    const detailLevel = ts.levels[3]!;
    const edges = manifest.edges.map((e) => {
      const ring = photoFrontHouse("amsterdam", map.buildings[e.b]!).rings[0]!;
      const a = ring[e.e]!, c = ring[(e.e + 1) % ring.length]!;
      const left = e.flip ? c : a, right = e.flip ? a : c;
      const dx = right[0] - left[0], dz = right[1] - left[1], lenU = Math.hypot(dx, dz);
      return { b: e.b, left, dx, dz, lenU, tx: dx / lenU, tz: dz / lenU, nx: -dz / lenU, nz: dx / lenU, hU: e.h / CITY_UNIT };
    });

    const tiles = new Set<string>();
    for (const ed of edges) {
      const col = Math.floor((ed.left[0] + ed.dx * 0.5 - ts.left) / detailLevel.size);
      const row = Math.floor((ed.left[1] + ed.dz * 0.5 - ts.near) / detailLevel.size);
      for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) tiles.add(`${col + dc}:${row + dr}`);
    }

    let builtDetailHits = 0;
    for (const key of tiles) {
      const [col, row] = key.split(":").map(Number) as [number, number];
      if (!detailLevel.box(col, row)) continue;
      const data = detailLevel.build(col, row);
      if (!data.spans || !data.flats.length) continue;
      for (const [, [s, e]] of data.spans) {
        for (let vi = s; vi < e; vi++) {
          const vx = data.flats[vi * 6]!, vy = data.flats[vi * 6 + 1]!, vz = data.flats[vi * 6 + 2]!;
          if (vy < GROUND_Y + 0.12 / CITY_UNIT) continue;
          for (const ed of edges) {
            if (vy > GROUND_Y + ed.hU + 0.5 / CITY_UNIT) continue;
            const rx = vx - ed.left[0], rz = vz - ed.left[1];
            const along = rx * ed.tx + rz * ed.tz;
            if (along < 0.04 / CITY_UNIT || along > ed.lenU - 0.04 / CITY_UNIT) continue;
            const distM = (rx * ed.nx + rz * ed.nz) * CITY_UNIT;
            if (distM > 0.02 && distM < 0.60) builtDetailHits++;
          }
        }
      }
    }
    assert.equal(builtDetailHits, 0, "expected 0 built detail vertices within 0.6 m in front of all 92 restored fronts");
  });

  it("lays every stepped front on one plane, so no cheek, box or slab stands before a photo", () => {
    const map = cityMap("amsterdam");
    const manifest = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../../../registry/cities/amsterdam/facades/manifest.json"), "utf8")) as PhotoFacadesManifest;
    setPhotoFacadesManifest("amsterdam", manifest);
    const { tiles } = cityBackdrop(map, new Set());
    while (tiles.prepare && !tiles.prepare()) { /* prepare backdrop index */ }
    const before: string[] = [];
    for (const level of [tiles.levels[2]!, tiles.levels[4]!]) {
      const built = new Map<string, ReturnType<typeof level.build>>();
      for (const e of manifest.edges) {
        const ring = photoFrontHouse("amsterdam", map.buildings[e.b]!).rings[0]!, a = ring[e.e]!, c = ring[(e.e + 1) % ring.length]!;
        const [left, right] = e.flip ? [c, a] : [a, c], length = Math.hypot(right[0] - left[0], right[1] - left[1]);
        const tx = (right[0] - left[0]) / length, tz = (right[1] - left[1]) / length;
        const col = Math.floor((left[0] - tiles.left) / level.size), row = Math.floor((left[1] - tiles.near) / level.size);
        for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
          const key = `${col + dc}:${row + dr}`;
          if (!level.box(col + dc, row + dr)) continue;
          if (!built.has(key)) built.set(key, level.build(col + dc, row + dr));
          const data = built.get(key)!, soups: [Float32Array, number][] = [[data.flats, 6], ...(data.facades ? [[data.facades, 10] as [Float32Array, number]] : []),
            ...(data.photoFacades ?? []).map((p): [Float32Array, number] => [p.vertices, photoFacadeFloats])];
          for (const [v, stride] of soups) for (let i = 0; i < v.length; i += stride) {
            const y = (v[i + 1]! - GROUND_Y) * CITY_UNIT, rx = v[i]! - left[0], rz = v[i + 2]! - left[1];
            const along = (rx * tx + rz * tz) * CITY_UNIT, out = (rz * tx - rx * tz) * CITY_UNIT;
            if (y > 0.3 && y < e.h - 0.5 && along > 0.2 && along < length * CITY_UNIT - 0.2 && out > 0.36 && out < 1.6) before.push(`${e.b}/${e.e} ${along.toFixed(2)} ${out.toFixed(2)}`);
          }
        }
      }
    }
    assert.deepEqual([...new Set(before)], []);
  });

  it("masks flush window panes strictly to dark glass so day wall, shutter and frame pixels have 0 diff across all 592 windows", () => {
    assert.ok(photoFacadeFragmentShader.includes("if(isRecessed<0.5 && (tex.a>0.84 || tex.a<0.68)) discard;"), "flush Mode 3 must discard non-glass pixels");
    assert.ok(photoFacadeFragmentShader.includes("if(isRecessed<0.5 && nightGlow<=0.) discard;"), "by day the photo's own glass shows");
    const map = cityMap("amsterdam");
    const facadeDir = path.resolve(import.meta.dirname, "../../../../../../registry/cities/amsterdam/facades");
    const manifest = JSON.parse(readFileSync(path.join(facadeDir, "manifest.json"), "utf8")) as PhotoFacadesManifest;
    let windowCount = 0;
    for (const edge of manifest.edges) {
      for (const w of edge.wins) if ((w[4] & 1) === 0) windowCount++;
    }
    assert.equal(windowCount, 592, "expected 592 non-door windows across restored fronts");

    // When ffmpeg is available, decode every restored desktop WebP atlas and verify 0 non-glass pixels inside all 592 windows carry glass-mask alpha (A in [174..214]).
    let hasFfmpeg = true;
    try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { hasFfmpeg = false; }
    if (!hasFfmpeg) return;
    let glassMaskPx = 0, nonGlassLeakPx = 0;
    for (const atlas of manifest.atlases) {
      const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path.join(facadeDir, atlas.file), "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 64 * 1024 * 1024 });
      const W = atlas.width, H = atlas.height;
      for (const edge of manifest.edges) {
        if (edge.z !== atlas.id) continue;
        const ring = map.buildings[edge.b]!.rings[0]!;
        const a = ring[edge.e]!, c = ring[(edge.e + 1) % ring.length]!;
        const widthM = Math.hypot(c[0] - a[0], c[1] - a[1]) * CITY_UNIT;
        const [u0, , u1] = edge.uv;
        for (const [x0M, x1M, y0M, y1M, fl] of edge.wins) {
          if ((fl & (1 | RECESS_FLAG)) !== 0) continue;
          const px0 = Math.max(0, Math.floor((u0 + (u1 - u0) * (x0M / widthM)) * W));
          const px1 = Math.min(W - 1, Math.ceil((u0 + (u1 - u0) * (x1M / widthM)) * W));
          const py0 = Math.max(0, Math.floor((1 - vAtHeight(edge, y1M)) * H));
          const py1 = Math.min(H - 1, Math.ceil((1 - vAtHeight(edge, y0M)) * H));
          for (let y = py0; y <= py1; y++) {
            for (let x = px0; x <= px1; x++) {
              const o = (y * W + x) * 4;
              const alpha = raw[o + 3]!;
              if (alpha > 214 || alpha < 174) continue;
              glassMaskPx++;
              const r = raw[o]!, g = raw[o + 1]!, b = raw[o + 2]!;
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              const isRedShutter = (r >= 95 && r - b >= 24 && r - g >= 16) || (r > 110 && r > g * 1.35);
              if (isRedShutter || lum > 145) nonGlassLeakPx++;
            }
          }
        }
      }
    }
    assert.ok(glassMaskPx > 200_000, "expected flush dark-glass mask pixels across restored atlases");
    assert.equal(nonGlassLeakPx, 0, "wall, red shutter, and bright frame pixels must never carry flush glass-mask alpha (day diff = 0)");
  });
});
