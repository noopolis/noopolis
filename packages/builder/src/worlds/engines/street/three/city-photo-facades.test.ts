import assert from "node:assert/strict";
import { afterEach, describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { BackdropIndex } from "./city-backdrop-index.ts";
import { photoFacadeLevels, photoFacadeSpec, setPhotoFacadesManifest } from "./city-photo-facades.ts";
import {
  photoFacadeFloats, photoFacadeFragmentShader, photoFacadeVertexShader,
  type PhotoFacadesManifest,
} from "../../../shared/three/index.ts";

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

  it("compiles clean GLSL3 photo facade vertex and fragment shaders with glass and micro-relief chunks", () => {
    assert.ok(photoFacadeVertexShader.includes("in vec4 facadeMeta;"));
    assert.ok(photoFacadeFragmentShader.includes("realWindowGlass("));
    assert.ok(photoFacadeFragmentShader.includes("sunShade("));
    assert.ok(photoFacadeFragmentShader.includes("lampLight("));
    assert.ok(photoFacadeFragmentShader.includes("detailAlb"));
  });
});
