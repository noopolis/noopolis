import { expect, it } from "vitest";
import { ancientPaint, citySolids, type AncientFinish } from "../../../shared/layout/index.ts";
import { finishInk } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { drawPlaceBuilding } from "../layout/city-map-places.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { pompeiiHouseMesh } from "../layout/pompeii-house-kit.ts";
import { streetSurvey } from "../layout/ancient-street-survey.ts";
import { drawPompeiiHouse } from "./city-backdrop-ancient.ts";
import { drawLandmark } from "./city-backdrop-landmarks.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { wayProfile } from "./city-detail-streets.ts";
import { groundPalette } from "./city-ground-layers.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";

const map = cityMap("pompeii");
const plot = (id: string) => map.buildings.find(b => pompeiiHouse(b)?.id === id)!;

function checkInk(sink: BackdropSink, ...finishes: AncientFinish[]): void {
  const values = sink.result();
  expect(values.every(Number.isFinite)).toBe(true);
  const tags = new Set<number>();
  for (let i = 3; i < values.length; i += 6) tags.add(Math.floor(values[i]! / 2));
  for (const tag of finishes) expect(tags, tag).toContain(finishInk(0, tag) / 2);
}

it("retains the place owner and marble counter in the shell, clay rims and lamps in the near layer", () => {
  const inn = plot("r7-i5-p17"), place = citySolids(), sink = new BackdropSink();
  drawPlaceBuilding(place, map, inn, "inn");
  expect(place.faces.every(f => f.owner === "inn")).toBe(true);
  expect(place.faces.some(f => f.paint.finish === "whiteMarble")).toBe(true);
  expect(place.faces.some(f => f.paint.finish === "terracotta")).toBe(true);
  expect(drawPompeiiHouse(sink, inn, true, map)).toBe(true);
  checkInk(sink, "whiteMarble", "plaster", "terracotta", "bronze");
  expect(sink.result().some((n, i) => i % 6 === 5 && n < 0)).toBe(true);
  // The thermopolium counter is a food-trade room kit (three recorded-median dolia, 16 sides each), tagged per room.
  const fittings = [...pompeiiHouseMesh(pompeiiHouse(inn)!, true).owners]
    .filter(([key]) => key.startsWith("r7-i5-p17/") && key.endsWith("/fittings")).flatMap(([, owner]) => owner.faces);
  expect(fittings.filter(f => f.paint.finish === "terracotta").length).toBeGreaterThanOrEqual(3 * 16);
});

it("routes one floor override without changing the adjacent mosaic or the Lupanar screed", () => {
  const poet = pompeiiHouse(plot("r6-i8-p5"))!, key = poet.id + "/3/floor";
  const mesh = pompeiiHouseMesh(poet, true, { [key]: ancientPaint("sectile", "#ede0c9") });
  expect(mesh.owners.get(key)?.faces[0]?.paint.finish).toBe("sectile");
  expect(mesh.owners.get(poet.id + "/8/floor")?.faces[0]?.paint.finish).toBe("tesserae");
  const near = new BackdropSink();
  drawPompeiiHouse(near, plot("r7-i12-p18"), true, map);
  checkInk(near, "cocciopesto", "plaster", "yellowTuff", "timber");
});

it("preserves the Forum building finishes through the landmark tile cache", () => {
  for (const [name, finish] of [["Temple of Jupiter", "greyTuff"], ["Basilica of Pompeii", "incertum"],
    ["Building of Eumachia", "whiteMarble"]] as const) {
    const b = map.buildings.find(b => b.name === name)!;
    for (let pass = 0; pass < 2; pass++) {
      const sink = new BackdropSink();
      drawLandmark(sink, map, b);
      checkInk(sink, finish, "terracotta");
      if (name === "Temple of Jupiter") checkInk(sink, "whiteMarble");
    }
  }
});

it("shares the tread gauge with the paving and never doubles a surveyed pedestrian kerb", () => {
  const survey = streetSurvey(map)!, palette = groundPalette(map.city);
  for (const road of [palette.clinker, palette.asphalt]) expect(road.cartGauge! * CITY_UNIT).toBeCloseTo(survey.gauge);
  expect(survey.lines.length).toBeGreaterThan(0);
  for (const line of survey.lines) {
    const street = map.ways.filter(way => way.name === line.street);
    expect(street.some(way => wayProfile(way, map.city).kerbs.some(Boolean))).toBe(false);
  }
});
