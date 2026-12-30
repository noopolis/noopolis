import assert from "node:assert/strict";
import { BoxGeometry, DataTexture, DoubleSide, FrontSide, Group, type Material, Mesh, MeshStandardMaterial } from "three";
import { describe, it, vi } from "vitest";
import { hasLandmarkFile, loadLandmarkFile } from "#landmark-models";
import { STATION_FLOOR_GLSL } from "./landmark-floor-glsl.ts";
import { dressStation, LandmarkGlbLayer, landmarkState } from "./landmark-glb-layer.ts";
import { applyGlowShader, applyStationShader, createHbfUniforms, syncHbfUniforms, takeBakedPictures } from "./landmark-hbf-gi.ts";
import type { SceneLighting } from "./scene-frame.ts";

describe("Authored landmark GLB catalog", () => {
  it("packs Berlin Hauptbahnhof near and phone GLBs with meshopt compression, cutaway groups, and dual Cycles GI lightmaps", async () => {
    for (const id of ["berlin-hbf-near", "berlin-hbf-phone"]) {
      assert.equal(hasLandmarkFile(id), true, id + " exists in landmarks/");
      const bytes = await loadLandmarkFile(id);
      assert.ok(bytes && bytes.byteLength > 100_000, id + " loads non-empty GLB bytes");
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      assert.equal(view.getUint32(0, true), 0x46546c67, id + " has glTF magic header");
      const jsonLen = view.getUint32(12, true);
      const doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen))) as {
        nodes?: { name?: string; mesh?: number }[];
        materials?: { name?: string }[];
        meshes?: { name?: string; primitives?: { attributes?: Record<string, number> }[] }[];
        extensionsUsed?: string[];
      };
      const names = new Set((doc.nodes ?? []).map((n) => n.name));
      for (const group of ["Hbf_UpperStadtbahn", "Hbf_MainHall", "Hbf_Exterior", "Hbf_Tiefbahnhof"]) {
        assert.ok(names.has(group), id + " contains group " + group);
      }
      const mats = new Set((doc.materials ?? []).map((m) => m.name));
      for (const carrier of ["__HbfLmSky", "__HbfLmLamp", "__HbfUpperLmSky", "__HbfUpperLmLamp", "__HbfTiefLm", "__HbfEnvSite", "__HbfEnvHall"]) {
        assert.ok(mats.has(carrier), id + " embeds Cycles GI/env carrier " + carrier);
      }
      const hallFloor = (doc.meshes ?? []).find((m) => m.name === "MainHall_granite_hall");
      assert.ok(hallFloor?.primitives?.[0]?.attributes?.["TEXCOORD_1"] !== undefined, id + " exports TEXCOORD_1 lightmap UVs");
      assert.ok(doc.extensionsUsed?.includes("EXT_meshopt_compression"), id + " is meshopt compressed");
      const seen = (doc.nodes ?? []).filter((n) => /^(Upper|MainHall|Exterior)_/.test(n.name ?? "")).reduce((sum, n) => sum + (doc.meshes?.[n.mesh ?? -1]?.primitives?.length ?? 0), 0);
      assert.ok(seen > 20 && seen <= 48, `${id} draws ${seen} parts above the ground, one for all glowing parts of a group`);
    }
  });

  it("takes the carriers of the baked pictures out of the scene, so that nothing is compiled that is never released", () => {
    const scene = new Group(), hall = new Group(), map = new DataTexture(new Uint8Array(4), 1, 1);
    const wall = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "Hbf_wall", map }));
    hall.add(wall, new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name: "__HbfLmSky", map })));
    scene.add(hall);
    const released = new Set<Material>(), pictures = takeBakedPictures(scene, released);
    assert.equal(pictures.get("LmSky"), map);
    assert.deepEqual(hall.children, [wall]);
    assert.equal(released.size, 1);
  });

  it("multiplies dual Cycles GI sky and lamp lightmaps by hour of day and zeroes sky underground", () => {
    const skyTex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const lampTex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const gi = createHbfUniforms(skyTex, lampTex);
    const day = { gain: [1, 1, 1], glow: 0, sun: { elevation: 35, direction: [0.3, 0.8, 0.5], color: [1, 0.95, 0.9], exposure: 1 } } as unknown as SceneLighting;
    const night = { gain: [0.35, 0.4, 0.5], glow: 1, sun: { elevation: -10, direction: [0, -1, 0], color: [0, 0, 0], exposure: 0 } } as unknown as SceneLighting;
    syncHbfUniforms(gi, day, "hall");
    const daySky = gi.uSkyGain.value;
    const dayLamp = gi.uLampGain.value;
    syncHbfUniforms(gi, night, "hall");
    assert.ok(daySky > gi.uSkyGain.value * 5, "sky GI lightmap drops at night");
    assert.ok(gi.uLampGain.value > dayLamp, "lamp GI lightmap boosts at night");
    assert.equal(gi.uSunColor.value.length(), 0, "live sun patch disables below horizon");
    syncHbfUniforms(gi, day, "tief");
    assert.equal(gi.uSkyGain.value, 0, "subterranean Tiefbahnhof takes zero sky light");
    assert.ok(gi.uLampGain.value > 0.4, "subterranean Tiefbahnhof runs overhead LED GI bounce");
  });

  it("gives every station surface deep shade by day for an eye in the halls, and leaves the night alone", () => {
    const tex = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    const gi = createHbfUniforms(tex, tex);
    for (const kind of ["baked", "floor", "paint"] as const) {
      const mat = new MeshStandardMaterial();
      applyStationShader(mat, gi, kind);
      const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <common>\n#include <colorspace_fragment>" };
      mat.onBeforeCompile(shader as never, null as never);
      assert.match(shader.fragmentShader, /vec3 hbfIndoorDay\(/, `${kind} carries the daylight of the halls`);
      assert.match(shader.fragmentShader.trimEnd(), /gl_FragColor\.rgb = hbfIndoorDay\(.*uHbfEye, uSkyGain\);$/, `${kind} draws it last`);
    }
    // The daylight sets in at a quarter of the noon sky (0.54)
    const share = (gain: [number, number, number], glow: number): number => {
      syncHbfUniforms(gi, { gain, glow, sun: null } as unknown as SceneLighting, "hall");
      return gi.uSkyGain.value / 0.54;
    };
    assert.ok(share([1, 1, 1], 0) > 0.8, "whole at noon");
    assert.ok(share([0.35, 0.4, 0.5], 1) < 0.25, "none at night");
  });

  it("draws no picture into the hall floor by day, only an even shine that fades towards the eye", () => {
    const gloss = /vec3 hbfFloorGloss\([\s\S]*?\n}/.exec(STATION_FLOOR_GLSL)![0];
    const dull = /vec3 dull = (.*);/.exec(gloss)![1]!;
    assert.doesNotMatch(dull, /seen|hbfRoomView|hbfHallEndView/, "the day's shine knows no walls or panes");
    assert.match(gloss, /return mix\(seen \* .*, dull, smoothstep\(0\.1, 0\.5, day\)\)/, "the mirror belongs to the night");
  });

  it("draws the night mirror without a hard edge where the view turns from one end of the hall to the other", () => {
    assert.match(STATION_FLOOR_GLSL, /float ahead = mix\(.*, smoothstep\(-0\.45, 0\.45, rL\.z\)\);/, "the ends of the hall blend");
    const end = /vec3 hbfHallEndView\([\s\S]*?\n}/.exec(STATION_FLOOR_GLSL)![0];
    assert.doesNotMatch(end, /[^h]step\(/, "walls, roof and glass front meet in soft corners");
  });

  it("lets signs, pictures and lamps share one material whose corners tell how strongly each glows", () => {
    const mat = new MeshStandardMaterial();
    applyGlowShader(mat, { value: 0 });
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>\n#include <colorspace_fragment>" };
    mat.onBeforeCompile(shader as never, null as never);
    assert.equal(mat.vertexColors, true);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= vColor\.r;/);
    assert.match(shader.fragmentShader, /diffuseColor\.rgb \*= vColor\.g;/);
    assert.match(shader.fragmentShader, /hbfFilmicSrgb\(gl_FragColor\.rgb, 1\.00\);$/);
  });

  it("shows the panes of a station from both sides, but a one-way pane only from its own", () => {
    const panes = ["Side_Glass", "Side_Glass_Oneway"].map((name) => new MeshStandardMaterial({ name, transparent: true, opacity: 0.8 }));
    const station = new Group(), sky = new DataTexture();
    station.name = "Station_Test";
    station.add(...panes.map((pane) => new Mesh(new BoxGeometry(), pane)));
    dressStation(new Group().add(station), { sky, interior: sky });
    assert.deepEqual(panes.map(({ side }) => side), [DoubleSide, FrontSide]);
  });

  it("releases loaded landmarks and environment targets after 12 seconds unused", () => {
    vi.useFakeTimers();
    try {
      const layer = new LandmarkGlbLayer({ prepare: () => Promise.resolve(), renderer: {} as never });
      const disposedGeo = vi.fn(), disposedMat = vi.fn(), disposedSky = vi.fn();
      const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
      mesh.geometry.dispose = disposedGeo;
      (mesh.material as MeshStandardMaterial).dispose = disposedMat;
      const root = new Group();
      root.add(mesh);
      // Seed an already-loaded landmark and PMREM target directly to test idle release deterministically.
      const internal = layer as unknown as {
        loaded: Map<string, unknown>;
        skyEnvRt: { dispose(): void } | null;
      };
      internal.loaded.set("test-landmark", { root, materials: [mesh.material], shadows: [], sync: () => {}, textures: [] });
      internal.skyEnvRt = { dispose: disposedSky };
      const lighting = { gain: [1, 1, 1] as const, glow: 0 };
      layer.emit([], [], lighting, false);
      vi.advanceTimersByTime(6_000);
      assert.equal(disposedGeo.mock.calls.length, 0);
      vi.advanceTimersByTime(7_000);
      assert.equal(disposedGeo.mock.calls.length, 1);
      assert.equal(disposedMat.mock.calls.length, 1);
      assert.equal(disposedSky.mock.calls.length, 1);
      assert.equal(landmarkState("test-landmark"), "loading");
      layer.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("releases loaded landmarks and environment targets immediately when returning to overview", () => {
    const layer = new LandmarkGlbLayer({ prepare: () => Promise.resolve(), renderer: {} as never });
    const disposedGeo = vi.fn(), disposedMat = vi.fn(), disposedSky = vi.fn();
    const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    mesh.geometry.dispose = disposedGeo;
    (mesh.material as MeshStandardMaterial).dispose = disposedMat;
    const root = new Group();
    root.add(mesh);
    const internal = layer as unknown as { loaded: Map<string, unknown>; skyEnvRt: { dispose(): void } | null };
    internal.loaded.set("overview-landmark", { root, materials: [mesh.material], shadows: [], sync: () => {}, textures: [] });
    internal.skyEnvRt = { dispose: disposedSky };
    layer.emit([], [], { gain: [1, 1, 1], glow: 0 }, false, false, true);
    assert.equal(disposedGeo.mock.calls.length, 1);
    assert.equal(disposedMat.mock.calls.length, 1);
    assert.equal(disposedSky.mock.calls.length, 1);
    assert.equal(landmarkState("overview-landmark"), "loading");
    layer.dispose();
  });
});
