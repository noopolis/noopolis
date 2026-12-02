import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { metersPerWorldUnit, validateSociety, type Society } from "@noopolis/model";
import { canalMetropolis, canalWard, registryWorld } from "../../simulation/catalog/index.ts";
import { projectFiles, liveChecks } from "../../simulation/export/index.ts";
import { frameTransition, sessionInput } from "../../simulation/live/index.ts";
import { metropolisScene, neighborhoodScene } from "../../worlds/engines/street/layout/street-models.ts";
import { createStreetRouter } from "../../worlds/engines/street/layout/street-paths.ts";
import { streetServices } from "../../worlds/engines/street/three/street-movement.ts";
import {
  REAL_TIME_SPEED,
  defaultPlaybackSpeed,
  formatSpeedOption,
  rainSecondsPerTick,
  rainTimeRate,
  speedOptions,
  stepIntervalMs,
} from "./live-speed.ts";

test("live playback defaults to real time (1s/s) when simulation specifies no speed override", () => {
  const newsroom: Society = validateSociety(registryWorld("organization/press-shift"));
  const input = sessionInput(projectFiles(newsroom));

  const speed = defaultPlaybackSpeed(newsroom, input);
  assert.equal(speed, REAL_TIME_SPEED);
  assert.equal(speed, 1);
  // Newsroom clock is 15s per tick (0.25 simulated minutes), so at 1x real time one tick takes 15,000ms.
  assert.equal(input.minutesPerTick, 0.25);
  assert.equal(stepIntervalMs(input.minutesPerTick, speed), 15_000);
  // A 1s tick takes 1000ms at 1x real time; a 5s tick takes 5000ms; a 5m tick takes 300,000ms.
  assert.equal(stepIntervalMs(1 / 60, 1), 1_000);
  assert.equal(stepIntervalMs(5 / 60, 1), 5_000);
  assert.equal(stepIntervalMs(5, 1), 300_000);
});

test("live playback respects an explicit simulation liveSession.speed override", () => {
  const newsroom: Society = validateSociety(registryWorld("organization/press-shift"));
  newsroom.liveSession = { ...newsroom.liveSession, speed: 60 };
  const input = sessionInput(projectFiles(newsroom));

  const speed = defaultPlaybackSpeed(newsroom, input);
  assert.equal(speed, 60);
  assert.equal(stepIntervalMs(input.minutesPerTick, speed), 250);
  assert.ok(speedOptions(15).includes(15));
  assert.equal(formatSpeedOption(1), "1× · Real time (1s/s)");
  assert.equal(formatSpeedOption(60), "60× (1m/s)");
});

test("live playback respects an explicit Simfile clock.speed override when liveSession.speed is unset", () => {
  const newsroom: Society = validateSociety(registryWorld("organization/press-shift"));
  const simfile = parse(String(newsroom.worldFiles?.Simfile)) as { clock: Record<string, unknown> };
  simfile.clock.speed = 12;
  if (newsroom.worldFiles) newsroom.worldFiles.Simfile = stringify(simfile);

  const input = sessionInput(projectFiles(newsroom));
  assert.equal(defaultPlaybackSpeed(newsroom, input), 12);
  assert.equal(stepIntervalMs(input.minutesPerTick, 12), 1_250);
});

test("street worlds calibrate Walk, Bicycle, Bus, Tram/Train, and Car speeds to realistic 1x real-time physical limits", () => {
  interface ParsedWorld {
    routes?: Record<string, { from: string; to: string; mode?: string; travel_ticks: number }>;
    services?: Record<string, { mode: string; stops: { travel_ticks: number; path: number[][] }[] }>;
  }
  const measure = (project: Society, sceneBuilder: typeof metropolisScene) => {
    const input = sessionInput(projectFiles(project));
    const tickSec = (input.minutesPerTick ?? 0) * 60;
    const world = parse(input.world) as ParsedWorld;
    const city = sceneBuilder(project);
    const router = createStreetRouter(city);
    const mPerUnit = metersPerWorldUnit(city.residentScale);
    const byMode = new Map<string, { dist: number; sec: number }>();
    for (const route of Object.values(world.routes ?? {})) {
      const mode = (route.mode || "walk").toLowerCase();
      const trip = router(route.from, route.to, mode);
      if (!trip) continue;
      const entry = byMode.get(mode) ?? { dist: 0, sec: 0 };
      entry.dist += trip.length;
      entry.sec += route.travel_ticks * tickSec;
      byMode.set(mode, entry);
    }
    const avgMps = (mode: string) => {
      const entry = byMode.get(mode);
      assert.ok(entry && entry.sec > 0, `expected routed ${mode} trips`);
      return (entry.dist * mPerUnit) / entry.sec;
    };
    const serviceMps = (mode: string) => {
      const svc = Object.values(world.services ?? {}).find((s) => s.mode === mode);
      assert.ok(svc, `expected ${mode} service`);
      let dist = 0, sec = 0;
      for (const stop of svc.stops) {
        for (let i = 1; i < stop.path.length; i++) {
          const a = stop.path[i - 1]!, b = stop.path[i]!;
          dist += Math.hypot(b[1]! - a[1]!, b[2]! - a[2]!, b[3]! - a[3]!);
        }
        sec += stop.travel_ticks * tickSec;
      }
      return (dist * mPerUnit) / sec;
    };
    return { avgMps, serviceMps };
  };

  const metro = measure(canalMetropolis(10), metropolisScene);
  assert.ok(metro.avgMps("walk") >= 1.2 && metro.avgMps("walk") <= 1.6, `walk m/s=${metro.avgMps("walk")}`);
  assert.ok(metro.avgMps("bicycle") >= 4.2 && metro.avgMps("bicycle") <= 5.4, `bicycle m/s=${metro.avgMps("bicycle")}`);
  assert.ok(metro.avgMps("car") >= 10.0 && metro.avgMps("car") <= 14.5, `car m/s=${metro.avgMps("car")}`);
  assert.ok(metro.serviceMps("bus") >= 7.5 && metro.serviceMps("bus") <= 11.5, `bus m/s=${metro.serviceMps("bus")}`);

  const ward = measure(canalWard(10), neighborhoodScene);
  assert.ok(ward.avgMps("walk") >= 1.2 && ward.avgMps("walk") <= 1.6, `ward walk m/s=${ward.avgMps("walk")}`);
  assert.ok(ward.avgMps("bicycle") >= 4.2 && ward.avgMps("bicycle") <= 5.4, `ward bicycle m/s=${ward.avgMps("bicycle")}`);
  assert.ok(ward.serviceMps("bus") >= 7.5 && ward.serviceMps("bus") <= 11.5, `ward bus m/s=${ward.serviceMps("bus")}`);
  assert.ok(ward.serviceMps("train") >= 7.5 && ward.serviceMps("train") <= 12.5, `ward train m/s=${ward.serviceMps("train")}`);
});

test("rain time scales to 1.0s/s at 1x real time and stays bounded at high playback speeds", () => {
  assert.equal(rainTimeRate(1), 1);
  assert.equal(rainTimeRate(0.5), 0.5);
  assert.equal(rainSecondsPerTick(0.25, 1), 15);
  assert.equal(rainSecondsPerTick(5 / 60, 1), 5);
  assert.ok(rainTimeRate(60) > 2 && rainTimeRate(60) < 4);
  assert.ok(rainTimeRate(300) > 3 && rainTimeRate(300) < 4.5);
});

test("active Canal Ward buses depart promptly and interpolate smoothly frame-by-frame at 1x real time", async () => {
  const project = canalWard(5);
  const files = projectFiles(project);
  const input = sessionInput(files);
  const world = parse(input.world) as { services?: Record<string, { mode: string; terminal?: string; stops: { id: string; dwell_ticks: number }[] }> };
  const busLine = Object.values(world.services ?? {}).find((s) => s.mode === "bus");
  assert.ok(busLine, "Canal Ward has a bus service");
  const terminal = busLine.stops.find((s) => s.id === busLine.terminal);
  assert.ok(terminal && terminal.dwell_ticks <= 6, `terminal dwell_ticks should be short at 1x, got ${terminal?.dwell_ticks}`);

  const manifest = files["live-session.json"];
  const engine = liveChecks(typeof manifest === "string" ? manifest : undefined)["preview/engine.mjs"];
  assert.ok(engine);
  const { createSession } = await import("data:text/javascript;base64," + Buffer.from(typeof engine === "string" ? engine : new TextDecoder().decode(engine)).toString("base64")) as {
    createSession(input: unknown): { step(): { frame: Parameters<typeof frameTransition>[1] } };
  };
  const run = createSession(input);
  const frames = Array.from({ length: 8 }, () => run.step().frame);
  // Find the first tick where a bus moves along its trail.
  let movingIndex = -1;
  let busId = "";
  for (let i = 1; i < frames.length; i++) {
    const moving = frames[i]?.vehicles?.find((v) => v.mode === "bus" && (v.trail?.length ?? 0) > 1);
    if (moving) { movingIndex = i; busId = moving.id; break; }
  }
  assert.ok(movingIndex > 0, "bus should depart within the first 8 ticks (40s at 1x)");
  const sampler = frameTransition(frames[movingIndex - 1], frames[movingIndex]!);
  assert.ok(sampler, "expected smooth transition sampler for moving bus");

  const samples = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((part) => {
    const at = sampler(part).vehicles?.find((v) => v.id === busId)?.at;
    assert.ok(at && at.length >= 3, `missing bus pose at part=${part}`);
    return at;
  });
  let totalDist = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!, b = samples[i]!;
    const step = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!);
    assert.ok(step > 0.05, `expected non-zero displacement between sub-tick frames ${i - 1}->${i}, got ${step}`);
    totalDist += step;
  }
  assert.ok(totalDist > 2, `expected substantial bus movement over 1 tick, got ${totalDist.toFixed(2)} units`);

  // Street ambient services stay hidden when trafficDistance is undefined (e.g. Play the newsroom).
  const newsroom = validateSociety(registryWorld("organization/press-shift"));
  const router = createStreetRouter(neighborhoodScene(newsroom));
  assert.deepEqual(streetServices(router, undefined, 1), []);
});
