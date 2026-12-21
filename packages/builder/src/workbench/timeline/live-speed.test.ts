import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { metersPerWorldUnit, parseWorldSource, validateSociety, type Society } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import {
  amsterdamNdsmSociety, amsterdamPilotSociety, amsterdamSociety, athensSociety, berlinSociety, berlinZehlendorfSociety, florenceSociety,
  gridSociety, newYorkSociety, parisSociety, pompeiiSociety, romeSociety, tokyoSociety,
} from "../../simulation/cities/index.ts";
import { projectFiles, liveChecks } from "../../simulation/export/index.ts";
import { frameTransition, sessionInput } from "../../simulation/live/index.ts";
import { createStreetRouter, metropolisScene, neighborhoodScene } from "../../worlds/contract/index.ts";
import {
  REAL_TIME_SPEED,
  TIME_JUMP_PRESETS,
  cloudSecondsPerTick,
  cloudTimeRate,
  defaultPlaybackSpeed,
  formatSpeedOption,
  parseTimeInput,
  rainSecondsPerTick,
  rainTimeRate,
  speedOptions,
  stepIntervalMs,
  targetTickForTime,
  weatherTiming,
} from "./live-speed.ts";
import { pressShiftWorld } from "../../simulation/catalog/press-shift-test-support.ts";

test("live playback defaults to real time (1s/s) when simulation specifies no speed override", () => {
  const newsroom: Society = validateSociety(pressShiftWorld());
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
  const newsroom: Society = validateSociety(pressShiftWorld());
  newsroom.liveSession = { ...newsroom.liveSession, speed: 60 };
  const input = sessionInput(projectFiles(newsroom));

  const speed = defaultPlaybackSpeed(newsroom, input);
  assert.equal(speed, 60);
  assert.equal(stepIntervalMs(input.minutesPerTick, speed), 250);
  assert.ok(speedOptions(15).includes(15));
  assert.equal(formatSpeedOption(1), "1× · Real time (1s/s)");
  assert.equal(formatSpeedOption(60), "60× (1m/s)");
});

test("the built-in cities and city projects open at 1x: none saves a faster playback speed", () => {
  const cities = [amsterdamNdsmSociety, amsterdamPilotSociety, amsterdamSociety, athensSociety, berlinSociety, berlinZehlendorfSociety,
    florenceSociety, newYorkSociety, parisSociety, pompeiiSociety, romeSociety, tokyoSociety].map((city) => city());
  const projects = ["society/berlin-alexanderplatz", "society/new-york-times-square"].map(registryWorld);
  for (const city of [...cities, ...projects]) {
    assert.equal(city.liveSession?.speed, undefined, city.name + " saves a playback speed");
    assert.equal(defaultPlaybackSpeed(city), 1, city.name + " opens faster than 1x");
  }
});

test("live playback respects an explicit Simfile clock.speed override when liveSession.speed is unset", () => {
  const newsroom: Society = validateSociety(pressShiftWorld());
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
    const world = parseWorldSource(input.world, input.worldFiles) as ParsedWorld;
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

  const metroProject = gridSociety(10, { layout: "metropolis" });
  for (const trip of metroProject.people[0]?.trips ?? []) {
    if (trip.id === "out" || trip.id === "back") trip.mode = "Car";
  }
  const metro = measure(metroProject, metropolisScene);
  assert.ok(metro.avgMps("walk") >= 1.2 && metro.avgMps("walk") <= 1.6, `walk m/s=${metro.avgMps("walk")}`);
  assert.ok(metro.avgMps("bicycle") >= 4.2 && metro.avgMps("bicycle") <= 5.4, `bicycle m/s=${metro.avgMps("bicycle")}`);
  assert.ok(metro.avgMps("car") >= 10.0 && metro.avgMps("car") <= 14.5, `car m/s=${metro.avgMps("car")}`);
  assert.ok(metro.serviceMps("bus") >= 7.5 && metro.serviceMps("bus") <= 11.5, `bus m/s=${metro.serviceMps("bus")}`);

  const city = measure(gridSociety(10), neighborhoodScene);
  assert.ok(city.avgMps("walk") >= 1.2 && city.avgMps("walk") <= 1.6, `city walk m/s=${city.avgMps("walk")}`);
  assert.ok(city.avgMps("bicycle") >= 4.2 && city.avgMps("bicycle") <= 5.4, `city bicycle m/s=${city.avgMps("bicycle")}`);
  assert.ok(city.serviceMps("bus") >= 7.5 && city.serviceMps("bus") <= 11.5, `city bus m/s=${city.serviceMps("bus")}`);
  assert.ok(city.serviceMps("train") >= 7.5 && city.serviceMps("train") <= 12.5, `city train m/s=${city.serviceMps("train")}`);
});

test("rain time scales to 1.0s/s at 1x real time and stays bounded at high playback speeds", () => {
  assert.equal(rainTimeRate(1), 1);
  assert.equal(rainTimeRate(0.5), 0.5);
  assert.equal(rainSecondsPerTick(0.25, 1), 15);
  assert.equal(rainSecondsPerTick(5 / 60, 1), 5);
  assert.ok(rainTimeRate(60) > 2 && rainTimeRate(60) < 4);
  assert.ok(rainTimeRate(300) > 3 && rainTimeRate(300) < 4.5);
});

test("cloud time matches real time at 1x, scales smoothly below 1x, and caps at 6x for fast-forward", () => {
  assert.equal(cloudTimeRate(1), 1);
  assert.equal(cloudTimeRate(0.5), 0.5);
  assert.equal(cloudSecondsPerTick(5 / 60, 1), 5);
  assert.equal(cloudSecondsPerTick(5 / 60, 0.5), 5);
  assert.ok(cloudTimeRate(10) > 2 && cloudTimeRate(10) < 4);
  assert.ok(cloudTimeRate(60) > 4 && cloudTimeRate(60) < 5.5);
  assert.ok(cloudTimeRate(300) > 5 && cloudTimeRate(300) <= 6);
  assert.equal(cloudTimeRate(1000), 6);
  const timing300 = weatherTiming(5 / 60, 300);
  assert.equal(timing300.tickSeconds, 5);
  assert.equal(timing300.rainSecPerTick, rainSecondsPerTick(5 / 60, 300));
  assert.equal(timing300.cloudSecPerTick, cloudSecondsPerTick(5 / 60, 300));
  // At 300x (60 ticks per real second), total cloud-seconds per real second stays capped <= 6.
  assert.ok(timing300.cloudSecPerTick * 60 <= 6 && timing300.cloudSecPerTick * 60 > 5);
});

test("active city buses depart promptly and interpolate smoothly frame-by-frame at 1x real time", async () => {
  const project = gridSociety(5);
  const files = projectFiles(project);
  const input = sessionInput(files);
  const world = parseWorldSource(input.world, input.worldFiles) as { services?: Record<string, { mode: string; terminal?: string; stops: { id: string; dwell_ticks: number }[] }> };
  const busLine = Object.values(world.services ?? {}).find((s) => s.mode === "bus");
  assert.ok(busLine, "city has a bus service");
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
});

test("parseTimeInput parses valid 24-hour HH:MM strings and rejects invalid inputs", () => {
  assert.equal(parseTimeInput("00:00"), 0);
  assert.equal(parseTimeInput("07:00"), 420);
  assert.equal(parseTimeInput("12:30"), 750);
  assert.equal(parseTimeInput("18:30"), 1110);
  assert.equal(parseTimeInput("23:00"), 1380);
  assert.equal(parseTimeInput("23:59"), 1439);
  assert.equal(parseTimeInput("7:05"), 425);
  assert.equal(parseTimeInput("24:00"), undefined);
  assert.equal(parseTimeInput("12:60"), undefined);
  assert.equal(parseTimeInput(""), undefined);
  assert.equal(parseTimeInput("noon"), undefined);
  assert.equal(TIME_JUMP_PRESETS.length, 4);
});

test("targetTickForTime handles forward jumps, wrap-around restarts, and clamping across 5s, 15s, and 1m cadences", () => {
  // 5s ticks (grid city: 24h starting at 07:00 = 420m, 17,280 ticks).
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 23 * 60,
      startMinute: 7 * 60,
      currentTick: 120, // 07:10
      minutesPerTick: 5 / 60,
      maxTicks: 17_280,
    }),
    { tick: 11_520, restart: false, clamped: false },
  );
  // Wrap-around on 5s ticks: currently at 23:00 (tick 11520), jump back to 12:30 (330m after 07:00 -> tick 3960).
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 12 * 60 + 30,
      startMinute: 7 * 60,
      currentTick: 11_520,
      minutesPerTick: 5 / 60,
      maxTicks: 17_280,
    }),
    { tick: 3_960, restart: true, clamped: false },
  );
  // Wrap-around to startMinute (07:00) restarts at tick 0.
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 7 * 60,
      startMinute: 7 * 60,
      currentTick: 120,
      minutesPerTick: 5 / 60,
      maxTicks: 17_280,
    }),
    { tick: 0, restart: true, clamped: false },
  );

  // 15s ticks (0.25m per tick, 24h starting at 08:00 = 480m, 5,760 ticks).
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 18 * 60 + 30,
      startMinute: 8 * 60,
      currentTick: 40, // 08:10
      minutesPerTick: 0.25,
      maxTicks: 5_760,
    }),
    { tick: 2_520, restart: false, clamped: false },
  );
  // Wrap-around on 15s ticks: at 18:30, jump to 09:00 (60m after 08:00 -> tick 240).
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 9 * 60,
      startMinute: 8 * 60,
      currentTick: 2_520,
      minutesPerTick: 0.25,
      maxTicks: 5_760,
    }),
    { tick: 240, restart: true, clamped: false },
  );

  // 1m ticks (1.0m per tick, 24h starting at 07:00, 1,440 ticks).
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 12 * 60 + 30,
      startMinute: 7 * 60,
      currentTick: 15, // 07:15
      minutesPerTick: 1,
      maxTicks: 1_440,
    }),
    { tick: 330, restart: false, clamped: false },
  );
  // Wrap-around across midnight on 1m ticks: start 07:00, jump to 01:00 (18h = 1080m after 07:00).
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 60,
      startMinute: 7 * 60,
      currentTick: 1_200, // 03:00
      minutesPerTick: 1,
      maxTicks: 1_440,
    }),
    { tick: 1_080, restart: true, clamped: false },
  );

  // Short session (Newsroom: 30 ticks at 15s from 08:00 -> 08:00..08:07) clamps out-of-range targets to maxTick.
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 23 * 60,
      startMinute: 8 * 60,
      currentTick: 4,
      minutesPerTick: 0.25,
      maxTicks: 30,
    }),
    { tick: 29, restart: false, clamped: true },
  );

  // Already within the requested minute stays on the current tick.
  assert.deepEqual(
    targetTickForTime({
      targetMinute: 8 * 60,
      startMinute: 8 * 60,
      currentTick: 2,
      currentMinute: 8 * 60 + 0.5,
      minutesPerTick: 0.25,
      maxTicks: 30,
    }),
    { tick: 2, restart: false, clamped: false },
  );
});
