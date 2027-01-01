import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { pinLook, pinQuality } from "../../../core/index.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles, streetIndex, streetTile } from "../layout/city-street-tiles.ts";
import { provideSurvey, releaseSurveyCity, resetSurvey, surveyAt } from "../layout/city-survey-tiles.ts";
import { groundTrianglesVersion } from "../layout/city-ground-level.ts";
import { cityMap, loadCityMap } from "../layout/city-map-data.ts";
import { photoFacadeRestoredEdges, setPhotoFacadesManifest } from "../three/city-photo-state.ts";
import { cityBackdrop } from "../three/city-backdrop.ts";
import { holdCityData, releaseCityData } from "./street-opening.ts";

afterEach(() => {
  pinLook(null);
  pinQuality(null);
  resetStreetTiles();
  resetSurvey();
  setPhotoFacadesManifest("amsterdam", null);
  vi.unstubAllGlobals();
});

test("releaseCityData drops street tiles, photo facades, and survey data for departed cities", () => {
  pinLook("detailed");
  provideStreetIndex("amsterdam", { version: 2, unit: 2.4, tileSize: 48, origin: [0, 0], tiles: ["0_0"], sources: [] });
  provideStreetTile("amsterdam", 0, 0, {});
  setPhotoFacadesManifest("amsterdam", {
    version: 1, city: "amsterdam", attribution: "", atlases: [], colors: {},
    edges: [{ b: 1, e: 0, z: "z", uv: [0, 0, 1, 1], h: 10, flip: false, rgb: [128, 128, 128], trim: [200, 200, 200], gable: [], wins: [] }],
  });
  provideSurvey("berlin", { version: 1, unit: 2.4, tileSize: 48, origin: [0, 0], tiles: ["0_0"], sources: [] }, { "0_0": {} });

  assert.ok(streetIndex("amsterdam"));
  assert.ok(streetTile("amsterdam", 0, 0));
  assert.ok(photoFacadeRestoredEdges("amsterdam"));
  assert.ok(surveyAt("berlin", 1, 1));

  releaseCityData("rome");
  releaseSurveyCity("rome");
  assert.equal(streetIndex("amsterdam"), undefined);
  assert.equal(streetTile("amsterdam", 0, 0), undefined);
  assert.equal(photoFacadeRestoredEdges("amsterdam"), null);
  assert.equal(surveyAt("berlin", 1, 1), undefined);
});

test("closing one of two views keeps the city the other still draws", () => {
  pinLook("detailed");
  const index = { version: 2 as const, unit: 2.4, tileSize: 48, origin: [0, 0] as [number, number], tiles: ["0_0"], sources: [] };
  provideStreetIndex("amsterdam", index);
  const closeWorld = holdCityData("amsterdam"), closeFeed = holdCityData("amsterdam");
  closeFeed();
  closeFeed();
  assert.ok(streetIndex("amsterdam"), "the world still draws Amsterdam");

  const closePreview = holdCityData("berlin");
  assert.ok(streetIndex("amsterdam"), "a second city opens beside it");
  closePreview();
  assert.ok(streetIndex("amsterdam"));
  closeWorld();
  assert.equal(streetIndex("amsterdam"), undefined, "nobody draws it any more");
});

test("phone automatic mode keeps overview block tiles plain across roof refinement while desktop refines them", () => {
  const map = cityMap("berlin");
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("innerWidth", 390);
  const phoneAuto = cityBackdrop(map, new Set());
  assert.equal(phoneAuto.tiles.levels[1]?.keepOnRoofChange, true);

  vi.stubGlobal("innerWidth", 1440);
  const desktopAuto = cityBackdrop(map, new Set());
  assert.equal(desktopAuto.tiles.levels[1]?.keepOnRoofChange, undefined);

  vi.stubGlobal("innerWidth", 390);
  pinLook("detailed");
  const phonePinned = cityBackdrop(map, new Set());
  assert.equal(phonePinned.tiles.levels[1]?.keepOnRoofChange, undefined);
});

test("the last city view releases the terrain grid even when no other city opens", async () => {
  await loadCityMap("rome");
  const closeWorld = holdCityData("rome"), closeFeed = holdCityData("rome");
  try {
    const map = cityMap("rome");
    const before = groundTrianglesVersion(map);
    cityBackdrop(map, new Set());
    const attached = groundTrianglesVersion(map);
    assert.ok(attached > before);
    closeFeed();
    assert.equal(groundTrianglesVersion(map), attached);
    closeWorld();
    assert.equal(groundTrianglesVersion(map), attached + 1);
  } finally { closeFeed(); closeWorld(); }
});
