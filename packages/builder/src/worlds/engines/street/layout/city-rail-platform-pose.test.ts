import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { cityMapFiles } from "#city-maps";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { amsterdamSociety, berlinSociety, tokyoSociety } from "../../../../simulation/cities/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { RAILWAY_PLATFORM_Y, VIADUCT_DECK_DROP, VIADUCT_TRACK_Y } from "./city-map-levels.ts";
import { collectCityStopObstacles } from "./city-stop-obstacles.ts";
import { stopObstaclesHash } from "./city-traffic-codec.ts";
import type { Point2 } from "./street-path-types.ts";

function pointInRing(pt: Point2, ring: readonly Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0])) {
      inside = !inside;
    }
  }
  return inside;
}

function segmentDistance(pt: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / lenSq)) : 0;
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dz));
}

function minDistanceToRails(pt: Point2, rails: readonly { readonly kind: string; readonly points: readonly Point2[] }[]): number {
  let best = Infinity;
  for (const rail of rails) {
    if (rail.kind !== "rail") continue;
    for (let i = 0; i + 1 < rail.points.length; i++) {
      const d = segmentDistance(pt, rail.points[i]!, rail.points[i + 1]!);
      if (d < best) best = d;
    }
  }
  return best;
}

test("Berlin Friedrichstrasse S7 stop pose sits on the real platform clear of train tracks (julia-klein regression)", () => {
  const project = berlinSociety();
  const map = cityMapFor("berlin", project.mapArea);
  const prepared = prepareSession(project);
  assert.ok(prepared.input, "Berlin session should prepare cleanly");

  const s7Poses = prepared.input.settings.transitStopPoses?.["line-s7"];
  assert.ok(s7Poses, "expected line-s7 stop poses");
  const platforms = map.cover.filter((c) => c.kind === "platform" && (c.rings[0]?.length ?? 0) >= 3);

  for (const stopId of ["friedrichstrasse", "friedrichstrasse-r"]) {
    const pose = s7Poses[stopId];
    assert.ok(pose, `missing stop pose for line-s7/${stopId}`);
    const pt: Point2 = [pose[0], pose[2]];
    const onPlatform = platforms.some((p) => pointInRing(pt, p.rings[0]!));
    const railDist = minDistanceToRails(pt, map.rails);
    assert.ok(onPlatform, `line-s7/${stopId} pose [${pt.join(", ")}] must stand on a mapped platform polygon`);
    assert.ok(railDist >= 1.2, `line-s7/${stopId} pose is only ${railDist.toFixed(2)}u from rail centerline (min 1.2u)`);
  }
});

test("every non-edge Berlin surface rail stop pose stays clear of rail tracks", () => {
  const project = berlinSociety();
  const map = cityMapFor("berlin", project.mapArea);
  const prepared = prepareSession(project);
  assert.ok(prepared.input, "Berlin session should prepare cleanly");

  const lines = prepared.input.settings.transitLines ?? {};
  const edgeStops = (prepared.input.settings["transitEdgeStops"] as Record<string, string[]> | undefined) ?? {};
  const stopPoses = prepared.input.settings.transitStopPoses ?? {};
  const violations: string[] = [];

  for (const [serviceId, meta] of Object.entries(lines)) {
    if (meta.underground || (meta.mode !== "train" && meta.mode !== "subway")) continue;
    const edges = new Set(edgeStops[serviceId] ?? []);
    const poses = stopPoses[serviceId] ?? {};
    for (const [stopId, pose] of Object.entries(poses)) {
      if (edges.has(stopId)) continue;
      const pt: Point2 = [pose[0], pose[2]];
      const railDist = minDistanceToRails(pt, map.rails);
      if (railDist < 1.1) {
        violations.push(`${serviceId}/${stopId}: railDist=${railDist.toFixed(2)}u at [${pt[0].toFixed(2)}, ${pt[1].toFixed(2)}]`);
      }
    }
  }

  assert.deepEqual(violations, [], `Surface rail stop poses too close to rail tracks:\n${violations.join("\n")}`);
});

test("Amsterdam Centraal ground-level railway platform poses stand at RAILWAY_PLATFORM_Y (0.82), not buried at WALK_Y", () => {
  const project = amsterdamSociety();
  const map = cityMapFor("amsterdam", project.mapArea);
  const prepared = prepareSession(project);
  assert.ok(prepared.input, "Amsterdam session should prepare cleanly");

  const pose = prepared.input.settings.transitStopPoses?.["line-ic-direct"]?.["centraal-station"];
  assert.ok(pose, "missing stop pose for line-ic-direct/centraal-station");
  const pt: Point2 = [pose[0], pose[2]];
  const platforms = map.cover.filter((c) => c.kind === "platform" && (c.rings[0]?.length ?? 0) >= 3);
  assert.ok(platforms.some((p) => pointInRing(pt, p.rings[0]!)), "centraal-station must stand on a mapped platform");
  assert.ok(
    Math.abs(pose[1] - RAILWAY_PLATFORM_Y) <= 0.02,
    `centraal-station feet y=${pose[1].toFixed(3)} must match RAILWAY_PLATFORM_Y=${RAILWAY_PLATFORM_Y}`,
  );
});

test("Tokyo Yurakucho unmapped elevated stop stays on the viaduct deck clear of rails", () => {
  const project = tokyoSociety();
  const map = cityMapFor("tokyo", project.mapArea);
  const prepared = prepareSession(project);
  assert.ok(prepared.input, "Tokyo session should prepare cleanly");

  for (const serviceId of ["line-jr-jy", "line-jr-jk"]) {
    const pose = prepared.input.settings.transitStopPoses?.[serviceId]?.["yurakucho"];
    assert.ok(pose, `missing stop pose for ${serviceId}/yurakucho`);
    const pt: Point2 = [pose[0], pose[2]];
    const railDist = minDistanceToRails(pt, map.rails);
    assert.ok(railDist >= 1.1, `${serviceId}/yurakucho railDist=${railDist.toFixed(2)}u must stay >= 1.1u clear of rails`);
    assert.ok(railDist <= 1.22, `${serviceId}/yurakucho railDist=${railDist.toFixed(2)}u must remain inside viaduct deck`);
    assert.ok(
      Math.abs(pose[1] - (VIADUCT_TRACK_Y - VIADUCT_DECK_DROP)) <= 0.02,
      `${serviceId}/yurakucho feet y=${pose[1].toFixed(3)} must rest on viaduct deck ${(VIADUCT_TRACK_Y - VIADUCT_DECK_DROP).toFixed(3)}`,
    );
  }
});

test("display-only rail platform offsets preserve baked traffic.json stopHash across all five cities", () => {
  for (const cityId of ["amsterdam", "berlin", "paris", "tokyo", "florence"] as const) {
    const project = validateSociety(registryDocument(`society/${cityId}`));
    const scene = cityMapScene(project);
    const stops = collectCityStopObstacles(scene);
    const baked = cityMapFiles(cityId)?.traffic;
    assert.ok(baked, `${cityId} has baked traffic.json`);
    assert.equal(
      stopObstaclesHash(stops),
      baked.stopHash,
      `${cityId} stopObstaclesHash must match baked traffic.json stopHash`,
    );
  }
});
