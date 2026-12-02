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
