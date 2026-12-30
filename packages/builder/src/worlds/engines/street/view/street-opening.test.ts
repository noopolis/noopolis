import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { pinLook, pinQuality } from "../../../core/index.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles, streetIndex, streetTile } from "../layout/city-street-tiles.ts";
import { provideSurvey, releaseSurveyCity, resetSurvey, surveyAt } from "../layout/city-survey-tiles.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { photoFacadeRestoredEdges, setPhotoFacadesManifest } from "../three/city-photo-state.ts";
import { cityBackdrop } from "../three/city-backdrop.ts";
import { releaseCityData } from "./street-opening.ts";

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
  provideStreetIndex("amsterdam", { version: 1, unit: 2.4, tileSize: 48, origin: [0, 0], tiles: ["0_0"] });
  provideStreetTile("amsterdam", 0, 0, { version: 1 });
  setPhotoFacadesManifest("amsterdam", { version: 1, atlases: [], edges: [{ b: 1, e: 0, a: "z", u0: 0, u1: 1, v0: 0, v1: 1 }] });
  provideSurvey("berlin", { version: 1, unit: 2.4, tileSize: 48, origin: [0, 0], tiles: ["0_0"] }, { "0_0": { areas: [] } });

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
