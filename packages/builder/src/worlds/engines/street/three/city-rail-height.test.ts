// Verifies across all five real cities that every drawn rail vehicle (passing trains, S-Bahn, trams)
// rests on a real drawn surface (ground track, drawn viaduct deck, or landmark bridge deck) at both
// overview and detail zoom, does not clip through buildings, and that underground lines are never
// drawn above ground.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { compileProject, MAX_WORLD_UTF8_BYTES, parseProjectWorld, utf8ByteLength, validateSociety, type Society } from "@noopolis/model";
import {
  amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/cities/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import type { CitySolids } from "../../../shared/layout/index.ts";
import type { TileData, TileLevel, TileSource } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { GROUND_Y, TRACK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { sceneryTraffic } from "../view/street-scenery-trains.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { GROUND_TILE } from "./city-backdrop-index.ts";
import { tunnelPortals } from "./city-detail-rails.ts";

interface ServiceDef {
  mode: string;
  stops: { id: string; path: number[][] }[];
}

interface SessionJson {
  world: string;
  transitLines?: Record<string, { mode: string; underground?: boolean }>;
  transitStopPoses?: Record<string, Record<string, [number, number, number]>>;
}

interface Tri2 {
  ax: number; az: number; ay: number;
  bx: number; bz: number; by: number;
  cx: number; cz: number; cy: number;
  minX: number; maxX: number; minZ: number; maxZ: number;
}

const RAIL_MODES = new Set(["train", "tram", "rail", "subway"]);
const SUPPORT_TOL = 0.25;
const OVERVIEW_TOL = 0.30;

function extractTriangles(floats: Float32Array, stride: number, out: Tri2[]): void {
  const step = stride * 3;
  for (let i = 0; i + step <= floats.length; i += step) {
    const ax = floats[i]!, ay = floats[i + 1]!, az = floats[i + 2]!;
    const bx = floats[i + stride]!, by = floats[i + stride + 1]!, bz = floats[i + stride + 2]!;
    const cx = floats[i + stride * 2]!, cy = floats[i + stride * 2 + 1]!, cz = floats[i + stride * 2 + 2]!;
    // Only keep upward-facing or nearly horizontal support surfaces (skip vertical walls).
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const ny = Math.abs(uz * vx - ux * vz);
    const nx = uy * vz - uz * vy;
    const nz = ux * vy - uy * vx;
    if (ny < 0.35 * Math.hypot(nx, ny, nz)) continue;
    out.push({
      ax, ay, az, bx, by, bz, cx, cy, cz,
      minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
      minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
    });
  }
}

function extractMeshTriangles(mesh: CitySolids, out: Tri2[]): void {
  for (const face of mesh.faces) {
    const pts = face.points;
    if (pts.length < 3) continue;
    const a = pts[0]!;
    for (let i = 1; i + 1 < pts.length; i++) {
      const b = pts[i]!, c = pts[i + 1]!;
      const ax = a[0]!, ay = a[1]!, az = a[2]!;
      const bx = b[0]!, by = b[1]!, bz = b[2]!;
      const cx = c[0]!, cy = c[1]!, cz = c[2]!;
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const ny = Math.abs(uz * vx - ux * vz);
      const nx = uy * vz - uz * vy;
      const nz = ux * vy - uy * vx;
      if (ny < 0.35 * Math.hypot(nx, ny, nz)) continue;
      out.push({
        ax, ay, az, bx, by, bz, cx, cy, cz,
        minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
        minZ: Math.min(az, bz, cz), maxZ: Math.max(az, bz, cz),
      });
    }
  }
}

function triangleYAt(t: Tri2, x: number, z: number): number | undefined {
  if (x < t.minX - 1e-4 || x > t.maxX + 1e-4 || z < t.minZ - 1e-4 || z > t.maxZ + 1e-4) return undefined;
  const v0x = t.cx - t.ax, v0z = t.cz - t.az;
  const v1x = t.bx - t.ax, v1z = t.bz - t.az;
  const v2x = x - t.ax, v2z = z - t.az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-10) return undefined;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  if (u < -1e-3 || v < -1e-3 || u + v > 1.001) return undefined;
  return t.ay + u * (t.cy - t.ay) + v * (t.by - t.ay);
}

class SupportProbe {
  private readonly tiles: TileSource;
  private readonly cache = new Map<string, Tri2[]>();
  private readonly sceneTris: Tri2[] = [];

  constructor(tiles: TileSource, land: Float32Array, sceneMesh: CitySolids) {
    this.tiles = tiles;
    if (land.length) extractTriangles(land, 6, this.sceneTris);
    extractMeshTriangles(sceneMesh, this.sceneTris);
  }

  private levelTris(levelIdx: number, x: number, z: number): Tri2[] {
    const level: TileLevel | undefined = this.tiles.levels[levelIdx];
    if (!level) return [];
    const cols = Math.max(1, Math.ceil(this.tiles.width / level.size));
    const rows = Math.max(1, Math.ceil(this.tiles.depth / level.size));
    const col = Math.min(cols - 1, Math.max(0, Math.floor((x - this.tiles.left) / level.size)));
    const row = Math.min(rows - 1, Math.max(0, Math.floor((z - this.tiles.near) / level.size)));
    const out: Tri2[] = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = col + dc, r = row + dr;
        if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
        const box = level.box(c, r);
        if (!box || x < box[0] - 2 || x > box[1] + 2 || z < box[2] - 2 || z > box[3] + 2) continue;
        const key = `${levelIdx}:${c}:${r}`;
        let tris = this.cache.get(key);
        if (!tris) {
          tris = [];
          const data: TileData = level.build(c, r);
          if (data.flats.length) extractTriangles(data.flats, 6, tris);
          if (data.ground?.length) extractTriangles(data.ground, 7, tris);
          this.cache.set(key, tris);
        }
        for (const tri of tris) {
          if (x >= tri.minX - 0.5 && x <= tri.maxX + 0.5 && z >= tri.minZ - 0.5 && z <= tri.maxZ + 0.5) out.push(tri);
        }
      }
    }
    return out;
  }

  /** Highest drawn support surface <= maxY at (x, z), checking ground/viaduct + landmark/house + optional detail tiles. */
  supportYAt(x: number, z: number, maxY: number, includeDetail: boolean): number | undefined {
    let best: number | undefined;
    const test = (tris: readonly Tri2[]) => {
      for (const t of tris) {
        const y = triangleYAt(t, x, z);
        if (y !== undefined && y <= maxY && (best === undefined || y > best)) best = y;
      }
    };
    test(this.sceneTris);
    // Level 0 = ground tiles (ground + rail viaducts); Level 2 = house tiles (landmarks + buildings); Level 3 = detail tiles.
    test(this.levelTris(0, x, z));
    test(this.levelTris(2, x, z));
    if (includeDetail) test(this.levelTris(3, x, z));
    return best;
  }

  /** Checks whether any drawn building roof in house tiles clips through the vehicle envelope (y + 0.35 .. y + 1.8). */
  blockingRoofAt(x: number, z: number, y: number): number | undefined {
    const houseTris = this.levelTris(2, x, z);
    for (const t of houseTris) {
      const ty = triangleYAt(t, x, z);
      // A roof sitting between rail+0.35 and rail+1.8 cuts directly through the train body (skip high sheds/vaults).
      if (ty !== undefined && ty > y + 0.35 && ty < y + 1.8) return ty;
    }
    return undefined;
  }
}

const CITIES: readonly [string, () => Society][] = [
  ["berlin", berlinSociety],
  ["amsterdam", amsterdamSociety],
  ["florence", florenceSociety],
  ["paris", parisSociety],
  ["tokyo", tokyoSociety],
];

describe("All five cities: drawn rail vehicles rest on real surfaces and underground runs stay hidden", () => {
  for (const [cityId, makeSociety] of CITIES) {
    it(`${cityId}: every rail vehicle rests on ground, viaduct or bridge deck and Simfile stays under 1 MiB`, () => {
      const project = validateSociety(makeSociety());
      const files = compileProject(project, liveSessionFiles);
      const sessionEntry = Object.entries(files).find(([name]) => name.endsWith("live-session.json"));
      assert.ok(sessionEntry, `${cityId}: missing live-session.json`);
      const session = JSON.parse(String(sessionEntry[1])) as SessionJson;
      const simPath = session.world.startsWith("preview/") ? session.world : `preview/${session.world}`;
      const simText = String(files[simPath] ?? files[session.world] ?? "");
      const simBytes = utf8ByteLength(simText);
      assert.ok(simBytes > 0 && simBytes <= MAX_WORLD_UTF8_BYTES, `${cityId}: Simfile ${simBytes} bytes exceeds ${MAX_WORLD_UTF8_BYTES}`);

      const world = parseProjectWorld(files, files[simPath] ? simPath : session.world).world as { services?: Record<string, ServiceDef> };
      const map = cityMap(cityId);
      const scene = cityMapScene(project, true, true);
      const backdrop = cityBackdrop(map, scene.mapSkip ?? new Set());
      while (backdrop.tiles.prepare && !backdrop.tiles.prepare());
      assert.ok(backdrop.tiles.levels[0]?.size === GROUND_TILE);
      const probe = new SupportProbe(backdrop.tiles, backdrop.land, scene.mesh);

      const issues: string[] = [];
      let surfaceSamples = 0;
      let undergroundSamples = 0;

      // 1. Sample every scenery passing train across its full departure cycle.
      const scenery = passingTrains(map);
      for (const train of scenery) {
        const steps = 36;
        for (let s = 0; s < steps; s++) {
          const tick = Math.round((train.headway * s) / steps);
          const { cars, poses } = sceneryTraffic([train], tick, scene.trainSets, scene.residentScale ?? 0.7);
          const drawn = [
            ...cars.map((c) => ({ id: c.id, at: c.at })),
            ...poses.map((p) => ({ id: p.id ?? train.id, at: p.at! })),
          ];
          for (const item of drawn) {
            const [x, y, z] = [item.at[0]!, item.at[1]!, item.at[2]!];
            surfaceSamples++;
            if (y < GROUND_Y - 0.05) {
              issues.push(`${item.id}@t=${tick}: drawn underground y=${y.toFixed(2)}`);
              continue;
            }
            const detailSupport = probe.supportYAt(x, z, y + 0.15, true);
            const gap = detailSupport === undefined ? Infinity : y - detailSupport;
            if (gap > SUPPORT_TOL || gap < -0.15) {
              issues.push(`${item.id}@t=${tick} [${x.toFixed(1)},${z.toFixed(1)}]: y=${y.toFixed(2)} support=${detailSupport?.toFixed(2) ?? "none"} gap=${gap.toFixed(2)}`);
            }
            if (y > TRACK_Y + 0.5) {
              const overviewSupport = probe.supportYAt(x, z, y + 0.15, false);
              const overGap = overviewSupport === undefined ? Infinity : y - overviewSupport;
              if (overGap > OVERVIEW_TOL) {
                issues.push(`${item.id}@t=${tick} [${x.toFixed(1)},${z.toFixed(1)}] OVERVIEW: elevated y=${y.toFixed(2)} has no overview viaduct (support=${overviewSupport?.toFixed(2) ?? "none"})`);
              }
              const roof = probe.blockingRoofAt(x, z, y);
              if (roof !== undefined) {
                issues.push(`${item.id}@t=${tick} [${x.toFixed(1)},${z.toFixed(1)}]: train at y=${y.toFixed(2)} clips building roof at y=${roof.toFixed(2)}`);
              }
            }
          }
        }
      }

      // 2. Sample every compiled Simfile rail/tram/subway service across all stop segments (full day).
      for (const [serviceId, svc] of Object.entries(world.services ?? {})) {
        if (!RAIL_MODES.has(svc.mode)) continue;
        const meta = session.transitLines?.[serviceId];
        const isUnderground = Boolean(meta?.underground);
        for (const stop of svc.stops) {
          for (let i = 0; i < stop.path.length; i++) {
            const wp = stop.path[i]!;
            const next = stop.path[i + 1];
            const points: [number, number, number][] = [[wp[1]!, wp[2]!, wp[3]!]];
            if (next) {
              const dist = Math.hypot(next[1]! - wp[1]!, next[3]! - wp[3]!);
              const sub = Math.min(8, Math.max(1, Math.floor(dist / 12)));
              for (let k = 1; k < sub; k++) {
                const t = k / sub;
                points.push([
                  wp[1]! + (next[1]! - wp[1]!) * t,
                  wp[2]! + (next[2]! - wp[2]!) * t,
                  wp[3]! + (next[3]! - wp[3]!) * t,
                ]);
              }
            }
            for (const [x, y, z] of points) {
              if (isUnderground) {
                undergroundSamples++;
                if (y >= GROUND_Y - 0.5) {
                  issues.push(`${serviceId}/${stop.id} [${x.toFixed(1)},${z.toFixed(1)}]: underground line at surface y=${y.toFixed(2)}`);
                }
                continue;
              }
              if (svc.mode === "subway" && y < GROUND_Y - 0.5) {
                undergroundSamples++;
                continue;
              }
              surfaceSamples++;
              if (y < GROUND_Y - 0.05) {
                issues.push(`${serviceId}/${stop.id} [${x.toFixed(1)},${z.toFixed(1)}]: surface line below ground y=${y.toFixed(2)}`);
                continue;
              }
              const detailSupport = probe.supportYAt(x, z, y + 0.15, true);
              const gap = detailSupport === undefined ? Infinity : y - detailSupport;
              if (gap > SUPPORT_TOL || gap < -0.15) {
                issues.push(`${serviceId}/${stop.id} [${x.toFixed(1)},${z.toFixed(1)}]: y=${y.toFixed(2)} support=${detailSupport?.toFixed(2) ?? "none"} gap=${gap.toFixed(2)}`);
              }
              if (y > TRACK_Y + 0.5) {
                const overviewSupport = probe.supportYAt(x, z, y + 0.15, false);
                const overGap = overviewSupport === undefined ? Infinity : y - overviewSupport;
                if (overGap > OVERVIEW_TOL) {
                  issues.push(`${serviceId}/${stop.id} [${x.toFixed(1)},${z.toFixed(1)}] OVERVIEW: elevated y=${y.toFixed(2)} support=${overviewSupport?.toFixed(2) ?? "none"}`);
                }
                const roof = probe.blockingRoofAt(x, z, y);
                if (roof !== undefined) {
                  issues.push(`${serviceId}/${stop.id} [${x.toFixed(1)},${z.toFixed(1)}]: train at y=${y.toFixed(2)} clips building roof at y=${roof.toFixed(2)}`);
                }
              }
            }
          }
        }
      }

      // 3. Verify non-edge surface rail stop poses rest on a real drawn surface (neither floating nor buried).
      const edgeStopMap = (session as { transitEdgeStops?: Record<string, string[]> }).transitEdgeStops ?? {};
      for (const [serviceId, svc] of Object.entries(world.services ?? {})) {
        if (!RAIL_MODES.has(svc.mode)) continue;
        const meta = session.transitLines?.[serviceId];
        if (meta?.underground) continue;
        const poses = session.transitStopPoses?.[serviceId];
        if (!poses) continue;
        const edges = new Set(edgeStopMap[serviceId] ?? []);
        for (const stop of svc.stops) {
          if (edges.has(stop.id)) continue;
          const pose = poses[stop.id];
          const wp0 = stop.path[0];
          if (!pose || !wp0) continue;
          const trackY = wp0[2]!;
          if (trackY < 0) continue;
          const support = probe.supportYAt(pose[0], pose[2], pose[1] + 0.15, true);
          const gap = support === undefined ? Infinity : pose[1] - support;
          if (gap > 0.15 || gap < -0.15) {
            issues.push(`stopPose ${serviceId}/${stop.id} [${pose[0].toFixed(1)},${pose[2].toFixed(1)}]: y=${pose[1].toFixed(3)} support=${support?.toFixed(3) ?? "none"} gap=${gap.toFixed(3)}`);
          }
          const buryingSurface = probe.supportYAt(pose[0], pose[2], pose[1] + 0.65, true);
          if (buryingSurface !== undefined && buryingSurface - pose[1] > 0.15) {
            issues.push(`stopPose ${serviceId}/${stop.id} [${pose[0].toFixed(1)},${pose[2].toFixed(1)}]: y=${pose[1].toFixed(3)} buried under surface=${buryingSurface.toFixed(3)}`);
          }
        }
      }

      assert.ok(surfaceSamples > 0, `${cityId}: sampled surface rail poses`);
      if (cityId === "berlin" || cityId === "amsterdam" || cityId === "paris" || cityId === "tokyo") {
        assert.ok(undergroundSamples > 0, `${cityId}: sampled underground rail poses`);
      }
      assert.equal(
        issues.length,
        0,
        `${cityId}: ${issues.length} rail height issues (of ${surfaceSamples} surface, ${undergroundSamples} underground samples):\n  ${issues.slice(0, 15).join("\n  ")}`,
      );

      // 4. Every rail tunnel portal sits on the ground (never floating in mid-air on a viaduct).
      for (const portal of tunnelPortals(map)) {
        assert.ok(
          portal.y === TRACK_Y || portal.y === WAY_Y,
          `${cityId}: tunnel portal at [${portal.at[0].toFixed(1)}, ${portal.at[1].toFixed(1)}] must sit on ground (got y=${portal.y.toFixed(2)})`,
        );
      }
    }, 60_000);
  }
});
