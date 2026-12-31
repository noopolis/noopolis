// Live playback speed and real-time step timing helpers.
// Default speed is 1x real time (1 simulated second per 1 real second) unless the simulation overrides it.
import type { Society } from "@noopolis/model";
import type { SessionInput } from "../../simulation/live/index.ts";

export const REAL_TIME_SPEED = 1;
export const SPEED_PRESETS = [0.5, 1, 2, 4, 10, 60, 300] as const;
export const SPEED_SEGMENTS = [1, 10, 60, 300] as const;

const validSpeed = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;

// Resolves the initial playback speed multiplier (simulated seconds per real second).
export function defaultPlaybackSpeed(
  project?: Pick<Society, "liveSession"> | null,
  input?: Pick<SessionInput, "settings"> | null,
): number {
  return validSpeed(input?.settings.speed) ?? validSpeed(project?.liveSession?.speed) ?? REAL_TIME_SPEED;
}

// Computes the real-world milliseconds for one simulation tick at the given real-time speed multiplier.
// At 1x real time, 1 simulated second takes 1000ms (e.g., 1s tick -> 1000ms, 1m tick -> 60000ms).
export function stepIntervalMs(minutesPerTick: number | undefined, speed: number): number {
  const simSeconds = typeof minutesPerTick === "number" && Number.isFinite(minutesPerTick) && minutesPerTick > 0
    ? minutesPerTick * 60
    : 1;
  const rate = validSpeed(speed) ?? REAL_TIME_SPEED;
  return (simSeconds * 1000) / rate;
}

// Weather animation rate in weather-seconds per real second:
// 1.0x at real time, proportional below 1x, and gently logarithmic above 1x so fast-forward never strobes.
export function rainTimeRate(speed: number): number {
  const rate = validSpeed(speed) ?? REAL_TIME_SPEED;
  return rate <= 1 ? rate : 1 + Math.log2(rate) * 0.35;
}

// Weather-seconds elapsed across one simulation tick at the given playback speed.
export function rainSecondsPerTick(minutesPerTick: number | undefined, speed: number): number {
  return (stepIntervalMs(minutesPerTick, speed) / 1000) * rainTimeRate(speed);
}

// Cloud animation rate in cloud-seconds per real second:
// 1.0x at real time (true physical wind and cumulus lifetime), proportional below 1x,
// and logarithmically compressed and capped at 6x above 1x so fast-forward never turns frantic.
export function cloudTimeRate(speed: number): number {
  const rate = validSpeed(speed) ?? REAL_TIME_SPEED;
  return rate <= 1 ? rate : Math.min(6, 1 + Math.log2(rate) * 0.6);
}

// Cloud-seconds elapsed across one simulation tick at the given playback speed.
export function cloudSecondsPerTick(minutesPerTick: number | undefined, speed: number): number {
  return (stepIntervalMs(minutesPerTick, speed) / 1000) * cloudTimeRate(speed);
}

export interface WeatherTiming {
  tickSeconds: number;
  rainSecPerTick: number;
  cloudSecPerTick: number;
}

// Sim seconds and speed-decoupled rain/cloud seconds per tick for live playback.
export function weatherTiming(minutesPerTick: number | undefined, speed: number): WeatherTiming {
  const tickSeconds = typeof minutesPerTick === "number" && Number.isFinite(minutesPerTick) && minutesPerTick > 0
    ? minutesPerTick * 60
    : 1;
  const stepSec = stepIntervalMs(minutesPerTick, speed) / 1000;
  return {
    tickSeconds,
    rainSecPerTick: stepSec * rainTimeRate(speed),
    cloudSecPerTick: stepSec * cloudTimeRate(speed),
  };
}

// Returns sorted speed choices, including any custom simulation override.
export function speedOptions(currentSpeed: number): number[] {
  const set = new Set<number>(SPEED_PRESETS);
  const custom = validSpeed(currentSpeed);
  if (custom !== undefined) set.add(custom);
  return [...set].sort((a, b) => a - b);
}

// Returns compact segmented speed pills, including any custom simulation override.
export function speedSegments(currentSpeed: number): number[] {
  const set = new Set<number>(SPEED_SEGMENTS);
  const custom = validSpeed(currentSpeed);
  if (custom !== undefined) set.add(custom);
  return [...set].sort((a, b) => a - b);
}

// Compact pill label for the segmented speed control (e.g. 1x, 10x, 60x, 5m).
export function formatSpeedShort(speed: number): string {
  if (speed >= 300 && speed % 60 === 0) return `${speed / 60}m`;
  return `${speed}×`;
}

// Human-readable speed option label for the Session Activity selector.
export function formatSpeedOption(speed: number): string {
  if (speed === 1) return "1× · Real time (1s/s)";
  if (speed >= 60 && speed % 60 === 0) return `${speed}× (${speed / 60}m/s)`;
  return `${speed}× (${speed}s/s)`;
}

export const TIME_JUMP_PRESETS = [
  { label: "07:00", title: "Jump to Morning (07:00)", minute: 7 * 60 },
  { label: "12:30", title: "Jump to Lunch (12:30)", minute: 12 * 60 + 30 },
  { label: "18:30", title: "Jump to Evening (18:30)", minute: 18 * 60 + 30 },
  { label: "23:00", title: "Jump to Night (23:00)", minute: 23 * 60 },
] as const;

export interface TimeJumpTarget {
  tick: number;
  restart: boolean;
  clamped: boolean;
}

const mod1440 = (minutes: number): number => ((minutes % 1440) + 1440) % 1440;

// Parses an "HH:MM" (or "H:MM") 24-hour time string into minutes since midnight [0, 1440).
export function parseTimeInput(value: string): number | undefined {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(value);
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return undefined;
  }
  return hours * 60 + minutes;
}

// Computes the target simulation tick for jumping to a requested time of day.
// Steps forward on the current pass when the target fits within the remaining ticks;
// otherwise restarts from tick 0 and advances to that time of day.
export function targetTickForTime(params: {
  targetMinute: number;
  startMinute: number;
  currentTick: number;
  currentMinute?: number | undefined;
  minutesPerTick: number | undefined;
  maxTicks: number;
}): TimeJumpTarget {
  const stepMin = typeof params.minutesPerTick === "number" && Number.isFinite(params.minutesPerTick) && params.minutesPerTick > 0
    ? params.minutesPerTick
    : 1;
  const maxTick = Math.max(0, Math.floor(params.maxTicks) - 1);
  const currentTick = Math.max(0, Math.min(maxTick, Math.floor(params.currentTick)));
  const target = mod1440(params.targetMinute);
  const start = mod1440(params.startMinute);
  const current = mod1440(params.currentMinute ?? (params.startMinute + currentTick * stepMin));

  if (Math.floor(current) === Math.floor(target) && Math.abs(current - target) < 1) {
    return { tick: currentTick, restart: false, clamped: false };
  }

  const forwardMinutes = mod1440(target - current);
  const forwardDelta = Math.max(1, Math.round(forwardMinutes / stepMin));
  const forwardTick = currentTick + forwardDelta;
  if (forwardTick <= maxTick) {
    return { tick: forwardTick, restart: false, clamped: false };
  }

  const fromStartMinutes = mod1440(target - start);
  const fromStartTick = Math.round(fromStartMinutes / stepMin);
  if (fromStartTick <= maxTick) {
    return { tick: fromStartTick, restart: true, clamped: false };
  }

  return { tick: maxTick, restart: false, clamped: true };
}

export const reducedMotion = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;
