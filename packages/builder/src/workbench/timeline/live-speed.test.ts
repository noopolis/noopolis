import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { metersPerWorldUnit, validateSociety, type Society } from "@noopolis/model";
import { canalMetropolis, canalWard, registryWorld } from "../../simulation/catalog/index.ts";
import { projectFiles } from "../../simulation/export/index.ts";
import { sessionInput } from "../../simulation/live/index.ts";
import { metropolisScene, neighborhoodScene } from "../../worlds/engines/street/layout/street-models.ts";
import { createStreetRouter } from "../../worlds/engines/street/layout/street-paths.ts";
import {
  REAL_TIME_SPEED,
  defaultPlaybackSpeed,
  formatSpeedOption,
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
