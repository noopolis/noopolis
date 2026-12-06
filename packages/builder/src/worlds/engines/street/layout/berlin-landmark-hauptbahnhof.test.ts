import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/catalog/index.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import { planFootprint } from "../../../shared/layout/footprint-plan.ts";
import {
  findHauptbahnhof, HBF_EW_LEN, HBF_STADTBAHN_Y, HBF_TOP, hauptbahnhofFrame, hauptbahnhofSkip,
  hauptbahnhofTrackElevation, hauptbahnhofVaultFrames,
} from "./berlin-landmark-hauptbahnhof-frame.ts";
import { HAUPTBAHNHOF, drawHauptbahnhof } from "./berlin-landmark-hauptbahnhof.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { landmarkSheds, landmarkTrackElevation } from "./city-map-landmarks.ts";
import { GROUND_Y, RESIDENT_SCALE, TRACK_Y } from "./city-map-levels.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { passingTrains } from "./city-map-trains.ts";

const map = cityMap("berlin");
const hbf = findHauptbahnhof(map)!;

describe("Berlin Hauptbahnhof landmark", () => {
  it("sits well inside the extended Berlin map with real-scale frame and curved Stadtbahn spline", () => {
    assert.ok(hbf, "Berlin Hauptbahnhof resolves on the map");
    const [minX, maxX, minZ, maxZ] = map.bounds;
    assert.ok((hbf.centre[0] - minX) * CITY_UNIT > 700, "at least 700 m inside western map edge");
    assert.ok((hbf.centre[1] - minZ) * CITY_UNIT > 800, "at least 800 m inside northern map edge");
    assert.ok(hbf.centre[0] < maxX && hbf.centre[1] < maxZ);
    const f = hauptbahnhofFrame(hbf);
    assert.ok(f.ns[1] > 0.5, "ns axis points south toward Washingtonplatz");
    assert.ok(f.ew[0] > 0.5, "ew axis points east toward Humboldthafen");
    assert.ok(Math.abs(f.ew[0] * f.ns[0] + f.ew[1] * f.ns[1]) < 1e-6, "ew and ns are orthogonal");
    assert.equal(Math.round(HBF_EW_LEN * CITY_UNIT), 321);
    assert.equal(Math.round(HBF_TOP * CITY_UNIT), 46);
  });

  it("skips unowned OSM roof and Buegelbau fragments while keeping named neighbouring buildings", () => {
    const skipped = new Set(hauptbahnhofSkip(map, hbf));
    assert.ok(skipped.size >= 10, "skips colliding unowned station roof and bridge fragments");
    const cube = map.buildings.find((b) => b.name === "Cube Berlin");
    const meininger = map.buildings.find((b) => b.name === "Meininger Berlin Hauptbahnhof");
    assert.ok(cube && !skipped.has(cube.index), "keeps Cube Berlin");
    assert.ok(meininger && !skipped.has(meininger.index), "keeps Meininger Berlin Hauptbahnhof");
  });

  it("draws the 321 m hall, Buegelbauten, platforms and DB tower to 46-48 m height", () => {
    const s = citySolids();
    const returnedTop = drawHauptbahnhof(s, map, hbf);
    assert.ok(s.faces.length > 500, "rich architectural face count (" + s.faces.length + ")");
    let minX = Infinity, maxX = -Infinity, maxY = 0;
    for (const face of s.faces) {
      for (const p of face.points) {
        assert.ok(p.every(Number.isFinite));
        minX = Math.min(minX, p[0] ?? 0);
        maxX = Math.max(maxX, p[0] ?? 0);
        maxY = Math.max(maxY, p[1] ?? 0);
      }
    }
    const spanM = (maxX - minX) * CITY_UNIT;
    const heightM = maxY * CITY_UNIT;
    assert.ok(spanM >= 310, "east-west structure spans at least 310 m (" + spanM.toFixed(1) + " m)");
    assert.ok(heightM >= 45 && heightM <= 48, "Buegelbauten height ~46-47.4 m (" + heightM.toFixed(1) + " m)");
    assert.ok(returnedTop <= (HAUPTBAHNHOF.top ?? Infinity));
  });

  it("exposes translucent glass vault frames and elevates Stadtbahn trains via generic landmark hooks", () => {
    const vaults = landmarkSheds(map);
    assert.equal(vaults.length, 4, "3 curved E-W barrel vault segments plus 1 N-S hall vault");
    assert.deepEqual(vaults.length, hauptbahnhofVaultFrames(map, hbf).length);
    const elev = landmarkTrackElevation(map);
    assert.ok(elev, "Berlin declares an elevated station track profile");
    assert.equal(landmarkTrackElevation(cityMap("amsterdam")), null, "cities without elevated stations return null");
    const yCenter = elev(hbf.centre[0], hbf.centre[1]) ?? TRACK_Y;
    assert.ok(Math.abs(yCenter - (GROUND_Y + HBF_STADTBAHN_Y)) < 0.05, "elevated +10 m at station centre");
    const yFar = hauptbahnhofTrackElevation(map, 0, 0);
    assert.equal(yFar, TRACK_Y, "returns to TRACK_Y far from station");
    const trains = passingTrains(map);
    assert.equal(trains.length, 3);
    for (const tr of trains) {
      const stopY = tr.path.atDistance(tr.stop).at[1]!;
      assert.ok(stopY > GROUND_Y + 3.5, tr.id + " stops on elevated +10 m Stadtbahn deck");
    }
  });

  it("plans four levels with Kemal and Stefan in DB Betriebszentrale and Markus in BVG Fahrdienst", () => {
    const project = validateSociety(berlinSociety());
    const layout = cityMapLayout(project);
    const placed = layout.placed.find((p) => p.site.place.id === "hauptbahnhof");
    assert.ok(placed?.footprint, "hauptbahnhof has a planned footprint");
    const floors = placed.footprint.floors();
    assert.equal(floors.length, 4, "4 levels: Tiefbahnhof, Erdgeschoss, 1. OG, Stadtbahnhalle");
    const dbOffice = floors[2]?.find((r) => r.name === "DB Betriebszentrale");
    assert.ok(dbOffice, "DB Betriebszentrale exists on 1. OG");
    const officeNames = dbOffice.people.map((p) => p.name).sort();
    assert.deepEqual(officeNames, ["Kemal Yilmaz", "Stefan Becker"]);
    const tramOffice = floors[1]?.find((r) => r.name === "BVG Fahrdienst");
    assert.ok(tramOffice, "BVG Fahrdienst exists on Erdgeschoss");
    assert.deepEqual(tramOffice.people.map((p) => p.name), ["Markus Schäfer"]);
    const travelCentre = floors[1]?.find((r) => r.name === "DB Reisezentrum");
    assert.ok(travelCentre, "DB Reisezentrum exists on Erdgeschoss");

    const own = HAUPTBAHNHOF.plan(map, hbf, []);
    const { frame } = planFootprint({
      rings: hbf.rings, door: hbf.rings[0]?.[0] ?? hbf.centre, base: .34, eave: own.eave, kind: "office",
      scale: RESIDENT_SCALE, floors: own.floors, spare: own.spare, storeys: own.storeys, rows: 2,
      ...(own.fill !== undefined && { fill: own.fill }), ...(own.levels && { levels: own.levels }),
      ...(own.ceilings && { ceilings: own.ceilings }), ...(own.lifts && { lifts: own.lifts }),
      axis: own.axis, hall: own.hall, fixtures: own.fixtures,
    });
    const viaductY = GROUND_Y + HBF_STADTBAHN_Y;
    assert.ok((frame.ceilings?.[2] ?? Infinity) < viaductY - .4, "1. OG ceiling stays well below +10 m viaduct");
    assert.ok(Math.abs((frame.levels[3] ?? 0) + .014 + .136 - viaductY) < .02, "Stadtbahnhalle deck aligns with +10 m viaduct");
    assert.ok((frame.lifts?.length ?? 0) >= 2, "declares generic panoramic lifts connecting all 4 levels");
    for (const lift of frame.lifts ?? []) {
      assert.deepEqual([...lift.floors], [0, 1, 2, 3]);
      assert.ok(inFootprint(lift.at, frame.rings), "lift " + lift.id + " sits inside footprint");
    }
    assert.equal(frame.fixtures?.length, 4);
    for (const [idx, fx] of (frame.fixtures ?? []).entries()) {
      assert.ok(fx.faces.length > 0, "floor " + idx + " has fixture faces");
      assert.ok(fx.labels.length > 0, "floor " + idx + " has fixture labels");
      for (const face of fx.faces) {
        for (const pt of face.points) {
          assert.ok(inFootprint([pt[0] ?? 0, pt[2] ?? 0], frame.rings), "floor " + idx + " fixture stays inside footprint");
        }
      }
    }
  });
});
