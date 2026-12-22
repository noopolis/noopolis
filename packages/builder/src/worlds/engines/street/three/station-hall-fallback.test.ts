import { afterEach, expect, it } from "vitest";
import type { WebGLRenderer } from "three";
import { pinLook } from "../../../core/index.ts";
import { LandmarkGlbLayer, landmarkState, noteLandmark } from "../../../shared/three/index.ts";
import { cityMesh } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import { stationPlaceGlbDraws } from "./station-place-glb.ts";
import { BIR_HAKEIM_HALL, birHakeimHall, isParisBirHakeimPlatform, parisBirHakeimFrameForTest } from "./station-place-paris.ts";
import { trainShedBodies } from "./city-train-sheds.ts";
import { drawnScene } from "./street-drawing.ts";

afterEach(() => { pinLook(null); noteLandmark(BIR_HAKEIM_HALL, "loading"); });

const settled = async (id: string): Promise<void> => { for (let i = 0; i < 50 && landmarkState(id) === "loading"; i++) await Promise.resolve(); };

it("asks for a hall's file once more when it fails, then gives up", async () => {
  let asked = 0;
  const layer = new LandmarkGlbLayer({ load: () => { asked++; return Promise.reject(new Error("offline")); }, prepare: () => Promise.resolve(), renderer: {} as WebGLRenderer });
  expect(layer.ready(BIR_HAKEIM_HALL)).toBe(false);
  await settled(BIR_HAKEIM_HALL);
  expect(asked).toBe(2);
  expect(landmarkState(BIR_HAKEIM_HALL)).toBe("failed");
  for (let i = 0; i < 5; i++) expect(layer.ready(BIR_HAKEIM_HALL)).toBe(false);
  expect(asked, "no more requests").toBe(2);
});

it("draws the map's own platforms, roof and rails when the hall cannot load, and asks for no more frames", () => {
  const map = cityMap("paris"), frame = parisBirHakeimFrameForTest(map)!, camera = { center: [frame.cx, frame.platY, frame.cz], w: 1280 } as const;
  const faces = (): number => trainShedBodies(map).reduce((sum, body) => sum + body.mesh!.faces.length, 0);
  pinLook("current");
  const plain = faces();
  pinLook("detailed");
  expect(faces()).toBeLessThan(plain);
  expect(stationPlaceGlbDraws(map, camera as never)).toHaveLength(1);
  noteLandmark(BIR_HAKEIM_HALL, "failed");
  expect(birHakeimHall(map)).toBeNull();
  expect(stationPlaceGlbDraws(map, camera as never), "nothing left to wait for").toHaveLength(0);
  expect(isParisBirHakeimPlatform(map, frame.covers[0]!)).toBe(false);
  expect(faces()).toBe(plain);
});

it("draws the map around a scene anew when the hall comes or goes, and only then", () => {
  pinLook("current");
  const scene = drawnScene({ mesh: cityMesh(), mapSkip: new Set<number>(), mapCity: "paris", buildings: [] } as unknown as StreetScene);
  const first = scene.mesh.backdrop;
  scene.refresh!();
  pinLook("pixel");
  scene.refresh!();
  expect(scene.mesh.backdrop).toBe(first);
  pinLook("detailed");
  scene.refresh!();
  const hall = scene.mesh.backdrop;
  expect(hall).not.toBe(first);
  scene.refresh!();
  expect(scene.mesh.backdrop).toBe(hall);
  noteLandmark(BIR_HAKEIM_HALL, "failed");
  scene.refresh!();
  expect(scene.mesh.backdrop).not.toBe(hall);
});
