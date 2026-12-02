import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { validateSociety, type Society } from "@noopolis/model";
import { registryWorld } from "../../simulation/catalog/index.ts";
import { projectFiles } from "../../simulation/export/index.ts";
import { sessionInput } from "../../simulation/live/index.ts";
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
  // Newsroom clock is 1m per tick (60 simulated seconds), so at 1x real time one tick takes 60,000ms.
  assert.equal(input.minutesPerTick, 1);
  assert.equal(stepIntervalMs(input.minutesPerTick, speed), 60_000);
  // A 1s tick takes 1000ms at 1x real time; a 5m tick takes 300,000ms at 1x real time.
  assert.equal(stepIntervalMs(1 / 60, 1), 1_000);
  assert.equal(stepIntervalMs(5, 1), 300_000);
});

test("live playback respects an explicit simulation liveSession.speed override", () => {
  const newsroom: Society = validateSociety(registryWorld("organization/press-shift"));
  newsroom.liveSession = { ...newsroom.liveSession, speed: 60 };
  const input = sessionInput(projectFiles(newsroom));

  const speed = defaultPlaybackSpeed(newsroom, input);
  assert.equal(speed, 60);
  assert.equal(stepIntervalMs(input.minutesPerTick, speed), 1_000);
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
  assert.equal(stepIntervalMs(input.minutesPerTick, 12), 5_000);
});
