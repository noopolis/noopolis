// Verifies that trams in every real city with tram lines stay on the exact drawn OSM tram rails
// across compiled service courses, continuous played stretches, interpolated sub-frames (all speeds)
// and after forward/backward time jumps.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { compileProject, parseProjectWorld, validateSociety, type Society } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, florenceSociety } from "../../../../simulation/catalog/index.ts";
import {
  engineModule, frameTransition, liveSessionFiles, sessionInput,
  type LiveFrame, type LiveSession, type SessionInput,
} from "../../../../simulation/live/index.ts";
import { cityMap } from "./city-map-data.ts";
import { lineIndex } from "./city-map-plane.ts";
import { drawnRailPoints, isTramTrack } from "./city-rail-drawn.ts";
import { cityTransit } from "./city-transit-data.ts";
import { pinToRail, railConnector, tramTrackGraph } from "./city-tram-graph.ts";
import { TERMINUS_REACH } from "./city-tram-track.ts";

interface EngineExports {
  createSession(input: SessionInput): LiveSession;
}

const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as EngineExports;

interface ServiceDef {
  mode: string;
  stops: { id: string; path: number[][] }[];
}

// Half standard gauge (1.435 m / 2 / 2.4 m/unit = 0.299 units). Keeping every tram centreline
// well inside half-gauge guarantees wheels stay squarely on the drawn steel rails.
const MAX_COURSE_RAIL_DIST = 0.08;
const MAX_PLAYED_RAIL_DIST = 0.15;

const TRAM_CITIES: readonly [string, () => Society][] = [
  ["amsterdam", amsterdamSociety],
  ["berlin", berlinSociety],
  ["florence", florenceSociety],
];

function drawnTramIndex(cityId: string) {
  const map = cityMap(cityId);
  // The lines the tracks are drawn along, curves and all (city-rail-drawn.ts).
  const rails = map.rails.filter(isTramTrack);
  assert.ok(rails.length > 0, `${cityId} has drawn surface tram rails`);
  return lineIndex(rails.map((r) => [...drawnRailPoints(map.rails, r)]));
}

function seekSession(
  input: SessionInput,
  current: { session: LiveSession; frame: LiveFrame },
  targetTick: number,
  restart: boolean,
): { session: LiveSession; frame: LiveFrame } {
  const target = Math.max(0, Math.min(input.settings.ticks - 1, Math.floor(targetTick)));
  const session = restart || current.session.done || current.session.tick > target
    ? createSession(input)
    : current.session;
  let frame = current.frame;
  while (session.tick <= target && !session.done) {
    frame = session.step().frame;
  }
  return { session, frame };
}

describe("Real-city trams run on drawn rails at every speed and after time jumps", () => {
  for (const [cityId, makeSociety] of TRAM_CITIES) {
    it(`${cityId}: every tram stays on drawn rails across courses, playback interpolation and time jumps`, () => {
      const transit = cityTransit(cityId);
      const tramLines = transit?.lines.filter((l) => l.mode === "tram") ?? [];
      assert.ok(tramLines.length > 0, `${cityId} has baked tram lines`);

      const railIdx = drawnTramIndex(cityId);
      const distToRail = (x: number, z: number): number => railIdx.near([x, z], 50)?.distance ?? Infinity;
      // Where a line runs off the drawn map its two tracks never meet near the terminus: the tram changes track there
      // as it turns off the map, a short step between rails the drawn track gives no way along.
      const graph = tramTrackGraph(cityMap(cityId));
      const offMapTurn = (p: number[], q: number[]): boolean => {
        const a = pinToRail(graph, [p[1]!, p[3]!]), b = pinToRail(graph, [q[1]!, q[3]!]);
        return !!a && !!b && Math.hypot(q[1]! - p[1]!, q[3]! - p[3]!) < 5 && !railConnector(graph, a, b, TERMINUS_REACH);
      };

      const project = validateSociety(makeSociety());
      const files = compileProject(project, liveSessionFiles);
      const world = parseProjectWorld(files, "preview/Simfile").world as { services?: Record<string, ServiceDef> };

      // 1. Compiled Simfile service paths stay on drawn rails at every waypoint and sub-segment.
      let maxCourseDist = 0;
      let worstCourse = "";
      let tramServices = 0;
      for (const [serviceId, svc] of Object.entries(world.services ?? {})) {
        if (svc.mode !== "tram") continue;
        tramServices++;
        for (const stop of svc.stops) {
          for (let i = 0; i < stop.path.length; i++) {
            const p = stop.path[i]!;
            const d = distToRail(p[1]!, p[3]!);
            if (d > maxCourseDist) {
              maxCourseDist = d;
              worstCourse = `${serviceId}/${stop.id}@wp${i} [${p[1]!.toFixed(1)},${p[3]!.toFixed(1)}]`;
            }
            if (i + 1 < stop.path.length) {
              const q = stop.path[i + 1]!;
              if (i + 2 === stop.path.length && offMapTurn(p, q)) continue;
              const len = Math.hypot(q[1]! - p[1]!, q[3]! - p[3]!);
              const steps = Math.max(2, Math.ceil(len / 0.5));
              for (let s = 1; s < steps; s++) {
                const t = s / steps;
                const x = p[1]! + (q[1]! - p[1]!) * t;
                const z = p[3]! + (q[3]! - p[3]!) * t;
                const ds = distToRail(x, z);
                if (ds > maxCourseDist) {
                  maxCourseDist = ds;
                  worstCourse = `${serviceId}/${stop.id}@seg${i}(t=${t.toFixed(2)}) [${x.toFixed(1)},${z.toFixed(1)}]`;
                }
              }
            }
          }
        }
      }
      assert.equal(tramServices, tramLines.length, `${cityId}: every tram line lowered to a service`);
      assert.ok(
        maxCourseDist <= MAX_COURSE_RAIL_DIST,
        `${cityId}: tram course deviated ${maxCourseDist.toFixed(3)}u > ${MAX_COURSE_RAIL_DIST}u at ${worstCourse}`,
      );

      // 2. Played stretch + interpolated sub-frames (covering 1x, 10x, 60x, 300x playback).
      const input = sessionInput(files);
      const run = createSession(input);
      let prev: LiveFrame | null = null;
      let maxPlayedDist = 0;
      let worstPlayed = "";
      const movedTrams = new Set<string>();
      const startPos = new Map<string, [number, number]>();

      const sampleFrame = (frame: LiveFrame, label: string): void => {
        for (const v of frame.vehicles ?? []) {
          if (v.mode !== "tram" || !v.at) continue;
          const x = v.at[0]!, z = v.at[2]!;
          const first = startPos.get(v.id);
          if (!first) startPos.set(v.id, [x, z]);
          else if (Math.hypot(x - first[0], z - first[1]) > 5) movedTrams.add(v.id);
          const d = distToRail(x, z);
          if (d > maxPlayedDist) {
            maxPlayedDist = d;
            worstPlayed = `${label} ${v.id} [${x.toFixed(1)},${z.toFixed(1)}]`;
          }
        }
      };

      const ticks = 80;
      for (let t = 0; t < ticks; t++) {
        const frame = run.step().frame;
        sampleFrame(frame, `tick=${frame.tick}`);
        if (prev) {
          const blend = frameTransition(prev, frame);
          if (blend) {
            for (const frac of [0.1, 0.25, 0.5, 0.75, 0.9]) {
              sampleFrame(blend(frac), `tick=${prev.tick}+${frac}`);
            }
          }
        }
        prev = frame;
      }
      assert.ok(movedTrams.size >= tramLines.length, `${cityId}: expected moving trams across lines (got ${movedTrams.size}/${tramLines.length})`);
      assert.ok(
        maxPlayedDist <= MAX_PLAYED_RAIL_DIST,
        `${cityId}: played tram deviated ${maxPlayedDist.toFixed(3)}u > ${MAX_PLAYED_RAIL_DIST}u at ${worstPlayed}`,
      );

      // 3. Forward and backward time jumps (matching worker seek), plus stepping and interpolation after each jump.
      let state = { session: run, frame: prev! };
      for (const [label, targetTick, restart] of [
        ["jump-fwd-120", 120, false],
        ["jump-fwd-180", 180, false],
        ["jump-back-30", 30, true],
      ] as const) {
        state = seekSession(input, state, targetTick, restart);
        sampleFrame(state.frame, label);
        let prior = state.frame;
        for (let step = 0; step < 6; step++) {
          if (state.session.done) break;
          const next = state.session.step().frame;
          state = { session: state.session, frame: next };
          sampleFrame(next, `${label}+step${step + 1}`);
          const blend = frameTransition(prior, next);
          if (blend) {
            for (const frac of [0.25, 0.5, 0.75]) {
              sampleFrame(blend(frac), `${label}+step${step}+${frac}`);
            }
          }
          prior = next;
        }
      }
      assert.ok(
        maxPlayedDist <= MAX_PLAYED_RAIL_DIST,
        `${cityId}: post-jump tram deviated ${maxPlayedDist.toFixed(3)}u > ${MAX_PLAYED_RAIL_DIST}u at ${worstPlayed}`,
      );
    }, 90_000);
  }
});
