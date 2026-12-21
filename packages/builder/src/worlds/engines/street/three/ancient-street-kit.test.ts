import { readFileSync } from "node:fs";
import { cityById } from "../layout/city-registry.ts";
import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { TileProp, TrafficPose } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { streetSurvey } from "../layout/ancient-street-survey.ts";
import { osmToPlodPoint } from "../layout/pompeii-street-sites.ts";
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
  assert.equal(rows.length, 36);
  assert.equal(survey.sites.length, 62);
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
  const edges = props.filter(p => p.near === kerb);
  assert.ok(edges.length > 500);
  assert.equal(new Set(edges.flatMap(p => p.provenance?.references ?? [])).size, 37);
  for (const id of ["kerb-osm-way-1193903553", "kerb-osm-way-1193903600"])
    assert.ok(edges.some(p => p.provenance?.references?.includes(id)), "surveyed pedestrian kerb " + id);
  // Classical street furniture (lamps, bollards, benches) is instanced masonry too, but only surveyed props carry provenance.
  const mapped = props.filter(p => p.masonry && p.provenance);
  assert.equal(mapped.filter(p => p.near !== kerb).length, 90 + 26);
  assert.ok(mapped.every(p => p.provenance?.source && p.provenance.status));
  assert.equal(survey.gauge, 1.35);
  for (const site of survey.sites) {
    const [x, z] = site.at, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    const offsets: number[] = treadOffsets(site.count, survey.gauge);
    for (const d of offsets) {
      const px: number = x - s * d / CITY_UNIT, pz: number = z + c * d / CITY_UNIT;
      const matches: TileProp[] = mapped.filter(p => Math.hypot(p.at[0] - px, p.at[2] - pz) < .001);
      assert.equal(matches.length, 1, site.source);
      const prop = matches[0]!;
      assert.ok(prop.near.length > prop.far.length && prop.far.length > 0);
      assert.equal(prop.scale, 1 / CITY_UNIT);
      if (site.kind !== "crossing") continue;
      assert.equal(prop.at[1], crossingLevel(map, site) + map.groundOffset(px, pz));
      for (const vertices of [prop.near, prop.far]) {
        const { length, riseX, riseZ, heightScale = 1 } = prop.masonry!;
        let bases = 0, tops = 0;
        let min = Infinity, max = -Infinity;
        for (let i = 0; i < vertices.length; i += 6) {
          // Follow the instance transform at every skirt and tread vertex.
          const u = vertices[i]! * length, h = vertices[i + 1]!, v = vertices[i + 2]!;
          const ground = map.groundOffset(px + (u * c - v * s) / CITY_UNIT, pz + (u * s + v * c) / CITY_UNIT);
          const height = h * heightScale + u * riseX + v * riseZ + (map.groundOffset(px, pz) - ground) * CITY_UNIT;
          if (h < 0) {
            assert.ok(height < -.02, "floating skirt " + site.source);
            bases++;
          } else if (h >= treadHeight - .001) {
            assert.ok(height > .2, "submerged tread " + site.source);
            tops++;
          }
          const across = d + v;
          min = Math.min(min, across);
          max = Math.max(max, across);
        }
        assert.ok(bases > 0 && tops > 0);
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
    const pose: TrafficPose = { mode: cart ? "cart" : "walk", at: [px, y, pz], moving: true, heading: site.yaw + (cart ? 0 : Math.PI / 2) + (sign < 0 ? Math.PI : 0) };
    const next = ancientStreetTraffic([pose], map)[0]!;
    const dx = (next.at![0]! - x) * CITY_UNIT, dz = (next.at![2]! - z) * CITY_UNIT;
    assert.ok(Math.abs(cart ? dx * c + dz * s - u : dz * c - dx * s - v) < 1e-6, "preserve progress " + site.source + " " + i + " " + pose.mode);
    if (cart && Math.abs(u - sign * .876) < .6) assert.ok(Math.abs(dz * c - dx * s) < .001, "axle steered through slots");
    if (!cart && Math.abs(v) <= ((site.count ?? 1) >= 3 ? 1.75 : .4)) {
      const current = crossingLevel(map, site) + map.groundOffset(next.at![0]!, next.at![2]!);
      assert.ok(next.at![1]! >= current + (site.height ?? treadHeight) / CITY_UNIT - 1e-6, site.source);
    }
    assert.deepEqual(pose.at, [px, y, pz], "the simulation pose stays untouched");
  }
}

test("walkers and carts traverse all rows in both directions", () => {
  for (const site of rows) for (const sign of [-1, 1]) for (const cart of [false, true]) traverse(site, cart, sign);
});

interface Entry {
  id: string;
  source: string;
  licence: string;
  status: string;
  district: boolean;
  kind?: string;
  subtype?: string;
  lat: number;
  lon: number;
  coord_frame?: string;
  stone_count?: number;
  stone_height_m?: number;
  height_m?: number;
  cart_gauge_m?: number;
}

test("every district crossing, fountain, distribution tower and visible street outlet matches its source", () => {
  function entries(file: string, key: string): Entry[] {
    const url = new URL("../../../../../scripts/pompeii-sources/street-furniture-" + file + ".json", import.meta.url);
    const data = JSON.parse(readFileSync(url, "utf8")) as Record<string, Entry[]>;
    return data[key]!.filter(s => s.district);
  }
  const crossings = entries("stepping-stones", "stepping_stones"), basins = entries("fountains", "fountains");
  const fixtures = entries("water-towers-drains-kerbs", "items");
  const references = new Set(map.ways.flatMap(way => survey.kerbs(way.name ?? "", -90, 75)?.references ?? []));
  const kerbs = fixtures.filter(r => r.kind === "kerb");
  assert.equal(kerbs.length, 41);
  assert.deepEqual(kerbs.filter(r => !references.has(r.id)).map(r => r.id).sort(),
    [1193903548, 1193903574, 1193903594, 1193903595].map(id => "kerb-osm-way-" + id));
  assert.equal(references.size, 37);
  const fittings = fixtures.filter(record =>
    record.kind === "water_tower" || ["kerb_drain_opening", "house_kerb_outlet", "bath_drain_outlet"].includes(record.subtype ?? ""));
  assert.deepEqual([crossings.length, basins.length, fittings.length], [24, 10, 9]);
  const all = [...crossings, ...basins, ...fittings];
  const matched = survey.sites.filter(site => site.catalogue);
  const districtIds = new Set(all.map(s => s.id));
  assert.deepEqual(matched.filter(s => districtIds.has(s.catalogue!.id)).map(s => s.catalogue!.id).sort(), all.map(s => s.id).sort());
  assert.equal(matched.length, all.length + 11);
  const { projection } = cityById("pompeii");
  for (const record of all) {
    const site = matched.find(s => s.catalogue!.id === record.id)!;
    assert.ok(record.source && record.licence);
    assert.equal(site.catalogue!.status, record.status);
    if (record.stone_count) {
      assert.equal(site.count, record.stone_count, record.id);
      assert.equal(site.height, record.stone_height_m, record.id);
      assert.equal(survey.gauge, record.cart_gauge_m, record.id);
    } else if (record.kind === "water_tower") assert.equal(site.height, record.height_m);
    else if (record.kind === "drain") assert.equal(site.kind, "drain");
    else assert.ok(site.kind.endsWith("lacus"));
    const rawPt = projection.point([record.lat, record.lon]);
    const [x, z] = record.coord_frame === "OSM" ? osmToPlodPoint(rawPt) : rawPt;
    if (typeof site.anchor !== "string")
      assert.ok(Math.hypot(site.anchor[0] - x, site.anchor[1] - z) * CITY_UNIT < .12, record.id);
    if (site.source.startsWith("OSM node ") && record.source.startsWith("OSM node/"))
      assert.ok(record.source.startsWith(site.source.replace("node ", "node/")), record.id);
    // Registered fixtures stay within 2.0 m of their catalogue record; the 3 Rocchio 2020 junction-arm
    // crossings sit 5 m down their arm from the catalogue intersection pin.
    const armCrossings = new Set(["ss-abbondanza-stabiana", "ss-stabiana-augustali", "ss-terme-fortuna-w"]);
    const delta = Math.hypot(site.at[0] - x, site.at[1] - z) * CITY_UNIT;
    assert.ok(delta <= (armCrossings.has(record.id) ? 5.5 : 2.0), record.id + ": " + delta.toFixed(2) + " m");
  }
});

test("walkers pass the Holconius basin and water tower along the kerb", () => {
  for (const site of survey.sites.filter(s => s.source === "Rocchio 2020 D" && s.kind !== "crossing")) {
    const [x, z] = site.at, c = Math.cos(site.yaw), s = Math.sin(site.yaw);
    for (const sign of [-1, 1]) for (let i = -10; i <= 10; i++) {
      const along = i * .1 * sign;
      const pose: TrafficPose = { at: [x + c * along / CITY_UNIT, 0, z + s * along / CITY_UNIT], mode: "walk",
        heading: sign > 0 ? site.yaw : site.yaw + Math.PI, moving: true };
      const [px, , pz] = ancientStreetTraffic([pose], map)[0]!.at!;
      const dx = (px! - x) * CITY_UNIT, dz = (pz! - z) * CITY_UNIT;
      assert.ok(Math.abs(dx * c + dz * s - along) < .001);
      assert.ok(dz * c - dx * s <= -1.09);
    }
  }
});

test("water tower tank uses weathered lead with a recessed basin rather than a flush cyan-teal cap", () => {
  const tower = ancientProp(map, "tower", 0, 0, 0, 0);
  for (const buf of [tower.near, tower.far]) {
    let topMaxY = -Infinity;
    for (let i = 0; i < buf.length; i += 6) {
      const y = buf[i + 1]!, r = buf[i + 3]!, g = buf[i + 4]!, b = buf[i + 5]!;
      if (y > topMaxY) topMaxY = y;
      // No bright cyan-teal tank surfaces anywhere on the water tower.
      assert.ok(!(b - r > 0.08 && g - r > 0.08), `unexpected cyan-teal vertex rgb=(${r.toFixed(2)},${g.toFixed(2)},${b.toFixed(2)}) at y=${y.toFixed(2)}`);
    }
    assert.ok(topMaxY >= 6.49, "tower reaches full rim height");
  }
});

test("stepping stones use rounded multi-ring domed volcanic boulders and warm basalt paving palette", () => {
  const step = ancientProp(map, "step", 0, 0, 0, 0).near;
  const tris = step.length / 18;
  // 12-sided x 4 bands (96 tris) + 12 domed crown tris = 108 tris, vs 56 for old 8-sided prism.
  assert.ok(tris >= 96, `expected rounded boulder mesh, got ${tris} triangles`);
  let maxY = -Infinity;
  for (let i = 1; i < step.length; i += 6) maxY = Math.max(maxY, step[i]!);
  assert.ok(maxY >= treadHeight + 0.015, `expected domed crown above ${treadHeight}, got ${maxY}`);
  const basaltHex = cityById("pompeii").definition.palette!.ground.asphalt;
  const r = parseInt(basaltHex.slice(1, 3), 16), b = parseInt(basaltHex.slice(5, 7), 16);
  assert.ok(r > b, `expected warm Vesuvian basalt (R > B), got ${basaltHex}`);
});
