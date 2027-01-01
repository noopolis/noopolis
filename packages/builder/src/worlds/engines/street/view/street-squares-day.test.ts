// Through a whole day nobody on a busy square stands frozen: everyone the session reports staying there, named people
// and counted crowd alike, moves, turns or visibly gestures within a few sim minutes, unless the pose states a reason
// to wait. The day comes from the real session, sampled once a sim minute; the people are the ones the street
// view draws, at every tick in between.
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { engineModule, prepareSession } from "../../../../simulation/live/index.ts";
import type { LiveSession, LiveStep, SessionInput } from "../../../../simulation/live/index.ts";
import { robotBodyMotion, sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { createStreetWalkers } from "./street-walkers.ts";

const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as
  { createSession(input: SessionInput): LiveSession };

// Dam Square in Amsterdam, and Marx-Engels-Forum beside the Fernsehturm in the Alexanderplatz preset.
const SQUARES = [
  { ref: "society/amsterdam", square: "dam-square", busy: 60 },
  { ref: "society/berlin-alexanderplatz", square: "marx-engels-forum", busy: 10 },
] as const;
// The view animates in five-second steps whatever the session's tick: a person may stand still at most five sim minutes.
const STEP_SECONDS = 5, MAX_STILL_STEPS = 60;
// What a viewer at street zoom can see: a step, a turn or a gesture.
const MOVED = 0.25, TURNED = 0.26, GESTURE = 0.3;

interface Watch { x: number; z: number; heading: number; since: number; seen: number }

describe("people staying on a busy square", () => {
  it.each(SQUARES)("never stand frozen on $square through a day", ({ ref, square: SQUARE, busy }) => {
    const preset = validateSociety(registryDocument(ref));
    // Both days are read once a sim minute, so both run at Amsterdam's tick: Berlin's own, a third of it, takes three times as long.
    const project = { ...preset, liveSession: { ...preset.liveSession, simSecondsPerTick: 15 } };
    const city = cityMapScene(project, false, false);
    const dam = city.buildings.get(SQUARE);
    assert.ok(dam?.kind === "park", `${SQUARE} is an open square in the scene`);
    const input = prepareSession(project).input;
    assert.ok(input, `${ref} compiles`);
    const session = createSession(input);
    assert.ok(session.seekCoarse, "the session samples a day coarsely");

    // One sample a sim minute: who stays on the square, counted and named.
    const tickSeconds = (input.minutesPerTick ?? STEP_SECONDS / 60) * 60, steps = tickSeconds / STEP_SECONDS;
    const minutes: { tick: number; crowd: number; named: string[] }[] = [];
    session.seekCoarse(input.settings.ticks, 0, (step: LiveStep) => {
      minutes.push({ tick: step.frame.tick, crowd: step.frame.crowd?.at[SQUARE] ?? 0,
        named: step.frame.agents.filter(agent => agent.place === SQUARE).map(agent => agent.id) });
    }, Math.max(1, Math.round(60 / tickSeconds)));
    assert.ok(minutes.length > 1000, `a day of minute samples (${minutes.length})`);
    const busiest = Math.max(...minutes.map(m => m.crowd + m.named.length));
    assert.ok(busiest >= busy, `${SQUARE} gets busy (${busiest} at most)`);

    const scale = city.residentScale ?? 1, at = dam.stay ?? dam.entrance;
    const pivot: [number, number, number] = [dam.x, at[1] ?? 0.33, dam.z];
    const home = sceneCamera(city.bounds, city.height, { yaw: 0.6, tilt: 0.9, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1440, 900);
    const camera = sceneCamera(city.bounds, city.height, { yaw: 0.6, tilt: 0.9, zoom: 14 / home.fit, orbitPan: { x: 0, y: 0 } },
      1440, 900, false, pivot);
    const walkers = createStreetWalkers(city, project);
    const watch = new Map<string, Watch>(), frozen = new Map<string, number>();
    let drawn = 0;
    for (let m = 0; m + 1 < minutes.length; m++) {
      const { tick, crowd, named } = minutes[m]!, next = minutes[m + 1]!.tick;
      // The street view hands people staying at a place to the walkers where their place puts them.
      const staying: StreetPose[] = named.map(id => ({ id, siteId: SQUARE, at: [at[0] ?? 0, at[1] ?? 0, at[2] ?? 0], heading: 0,
        mode: "walk", moving: false, scale }));
      // The street view hands the walkers its render tick in five-second steps (street-live.ts).
      for (let t = Math.round(tick * steps); t < next * steps; t++) {
        const renderTick = t + 0.37;
        const { robots } = walkers.prepare({ camera, walkers: staying, crowd: { at: { [SQUARE]: crowd }, travelling: 0 },
          recordedCohortMoving: 0, renderTick, overlay: undefined, selectedId: null });
        const present = new Set<string>();
        for (const robot of robots) {
          const id = robot.id, [x = 0, , z = 0] = robot.at ?? [];
          if (!id || robot.footFlow === "waiting" || robot.stage === "waiting") continue;
          if (Math.abs(x - dam.x) > dam.shell.width || Math.abs(z - dam.z) > dam.shell.depth) continue;
          present.add(id);
          drawn++;
          const heading = robot.heading ?? 0;
          const motion = robotBodyMotion(id, "standing", renderTick, robot.activity);
          const gesture = Math.max(Math.abs(motion?.headYaw ?? 0), -(motion?.deformation[2] ?? 0), motion?.deformation[1] ?? 0);
          const last = watch.get(id);
          if (!last) { watch.set(id, { x, z, heading, since: t, seen: t }); continue; }
          last.seen = t;
          const turned = Math.abs(Math.atan2(Math.sin(heading - last.heading), Math.cos(heading - last.heading)));
          if (robot.moving || gesture >= GESTURE || Math.hypot(x - last.x, z - last.z) >= MOVED * scale || turned >= TURNED) {
            Object.assign(last, { x, z, heading, since: t });
          } else if (t - last.since > MAX_STILL_STEPS) {
            frozen.set(id, Math.max(frozen.get(id) ?? 0, t - last.since));
          }
        }
        for (const id of watch.keys()) if (!present.has(id)) watch.delete(id);
      }
    }
    assert.ok(drawn > busy * 1000, `the square was drawn busy through the day (${drawn} people-ticks)`);
    const worst = [...frozen].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, still]) => `${id} ${still}`);
    assert.equal(frozen.size, 0, `people stood frozen for over five sim minutes: ${frozen.size} (${worst.join(", ")} in five-second steps)`);
  }, 600_000);
});
