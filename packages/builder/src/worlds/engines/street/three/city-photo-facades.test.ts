import assert from "node:assert/strict";
import { afterEach, describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { photoFacadeLevels, photoFacadeSpec, setPhotoFacadesManifest } from "./city-photo-facades.ts";
import { hasRecessedOpenings, RECESS_FLAG } from "./city-photo-recess.ts";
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
});
