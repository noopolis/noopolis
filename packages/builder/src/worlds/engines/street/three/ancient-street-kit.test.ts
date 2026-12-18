import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { TileProp, TrafficPose } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { streetSurvey } from "../layout/pompeii-street-sites.ts";
import { treadOffsets, type StreetSite } from "../layout/ancient-street-sites.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { cityDetail } from "./city-detail.ts";
import { ancientProp, treadHeight } from "./ancient-street-kit.ts";
import { ancientStreetTraffic } from "./ancient-street-traffic.ts";
import { crossingLevel } from "./ancient-street-detail.ts";

const map = cityMap("pompeii"), survey = streetSurvey(map)!;
const rows = survey.sites.filter(site => site.kind === "crossing");

test("mapped junctions keep their documented arms and distinct OSM sources", () => {
  const arms = (source: string) => rows.filter(site => site.source === source).map(site => [site.toward, site.count]);
  assert.deepEqual(arms("Rocchio 2020 D"), [["east", 3], ["north", 3], ["south", 4]]);
  assert.deepEqual(arms("Rocchio 2020 C"), [["north", 3], ["south", 3], ["west", 1], ["east", 1]]);
  assert.equal(rows.length, 30);
  assert.equal(survey.sites.length, 49);
  for (const site of survey.sites) {
    assert.ok(site.source && site.status);
    if (typeof site.anchor === "string" && !site.along && !site.across) {
      assert.ok(site.way.points.some(([x, z]) => x === site.at[0] && z === site.at[1]));
      assert.ok(map.ways.some(w => w.name === site.anchor && w.points.some(([x, z]) => x === site.at[0] && z === site.at[1])));
    }
  }
  for (const id of [2029605937, 318028790, 318033591, 318622964, 8929076317, 11082597289])
    assert.equal(survey.sites.filter(s => s.kind.endsWith("lacus") && s.source.includes(String(id))).length, 1);
  assert.equal(survey.kerbs("Via dell'Abbondanza", -90, 75)?.source, "OSM way 192397270");
  assert.equal(survey.kerbs("Forum of Pompeii", -120, 75), undefined);
  assert.equal(streetSurvey({ ...map, city: "amsterdam" }), undefined);
});

test("each mapped prop is owned by one detail tile and the actual treads clear both wheel tracks", () => {
  const index = new DetailIndex(map), detail = cityDetail(() => index), props: TileProp[] = [];
  for (let r = 0; r < index.rows; r++) for (let c = 0; c < index.columns; c++)
    if (detail.box(c, r)) props.push(...detail.build(c, r).props ?? []);
  const kerb = ancientProp(map, "kerb", 0, 0, 0, 0).near;
  assert.ok(props.filter(p => p.near === kerb).length > 500);
  assert.equal(props.filter(p => p.masonry && p.near !== kerb).length, 73 + 19);
  assert.equal(survey.gauge, 1.35);
  for (const site of survey.sites) {
    const [x, z] = site.at, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    const offsets: number[] = treadOffsets(site.count, survey.gauge);
    for (const d of offsets) {
      const px: number = x - s * d / CITY_UNIT, pz: number = z + c * d / CITY_UNIT;
      const matches: TileProp[] = props.filter(p => Math.hypot(p.at[0] - px, p.at[2] - pz) < .001 && p.masonry);
      assert.equal(matches.length, 1, site.source);
      const prop = matches[0]!;
      assert.ok(prop.near.length > prop.far.length && prop.far.length > 0);
      assert.equal(prop.scale, 1 / CITY_UNIT);
      if (site.kind !== "crossing") continue;
      assert.equal(prop.at[1], crossingLevel(map, site) + map.groundOffset(px, pz));
      for (const vertices of [prop.near, prop.far]) {
        let min = Infinity, max = -Infinity;
        for (let i = 0; i < vertices.length; i += 6) {
          const across = d + vertices[i + 2]!;
          min = Math.min(min, across);
          max = Math.max(max, across);
        }
        // Both the archaeological gauge and the wider heritage asset, with its .13 m tyre.
        for (const track of [1.35, 1.492]) for (const side of [-1, 1]) {
          const wheel = side * track / 2;
          assert.ok(max < wheel - .065 || min > wheel + .065, site.source);
        }
      }
    }
  }
});

function traverse(site: StreetSite, cart: boolean, sign: number): void {
  const [x, z] = site.at, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
  for (let i = -30; i <= 30; i++) {
    const u = cart ? i / 10 * sign : 0, v = cart ? .8 * sign : i / 10 * sign;
    const px = x + (c * u - s * v) / CITY_UNIT, pz = z + (s * u + c * v) / CITY_UNIT;
    const y = crossingLevel(map, site) + map.groundOffset(px, pz);
    const pose: TrafficPose = { mode: cart ? "cart" : "walk", at: [px, y, pz], moving: true, heading: site.yaw + (sign < 0 ? Math.PI : 0) };
    const next = ancientStreetTraffic([pose], map)[0]!;
    const dx = (next.at![0]! - x) * CITY_UNIT, dz = (next.at![2]! - z) * CITY_UNIT;
    assert.ok(Math.abs(cart ? dx * c + dz * s - u : dz * c - dx * s - v) < 1e-6, "preserve progress");
    if (cart && Math.abs(u - sign * .876) < .6) assert.ok(Math.abs(dz * c - dx * s) < .001, "axle steered through slots");
    if (!cart && Math.abs(v) <= 1.75) assert.ok(next.at![1]! >= y + treadHeight / CITY_UNIT - 1e-6);
    assert.deepEqual(pose.at, [px, y, pz], "the simulation pose stays untouched");
  }
}

test("walkers and carts traverse the southern Holconius row in both directions", () => {
  const site = rows.find(row => row.count === 4 && row.toward === "south")!;
  for (const sign of [-1, 1]) for (const cart of [false, true]) traverse(site, cart, sign);
});
