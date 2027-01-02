// The speed live playback really runs at. When the engine steps slower than the chosen speed asks, the clock runs
// as fast as it can and the speed controls say so: they never claim a speed the clock is not running.
import { REAL_TIME_SPEED, formatSpeedOption, stepIntervalMs } from "./live-speed.ts";

const validSpeed = (value: number): number | undefined => Number.isFinite(value) && value > 0 ? value : undefined;

/** How many recent step intervals the running speed is measured over. */
export const SPEED_WINDOW = 8;

const SAME_PICTURE_MS = 12;

const roundSpeed = (value: number): number => value >= 10 ? Math.round(value) : Math.round(value * 10) / 10;

// The speed the clock really runs at when steps come slower than the chosen speed asks: the median of recent step
// intervals, rounded. Undefined while the engine keeps up (within 10%) or too few steps have been measured.
export function runningSpeed(minutesPerTick: number | undefined, requested: number, intervalsMs: readonly number[]): number | undefined {
  if (intervalsMs.length < 3) return undefined;
  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const running = (stepIntervalMs(minutesPerTick, 1) / Math.max(.1, median));
  return running < (validSpeed(requested) ?? REAL_TIME_SPEED) * 0.9 ? roundSpeed(running) : undefined;
}

// Measures the speed live playback runs at from the arrival time of each consecutive frame. A pause, a new speed,
// a seek or a restart starts the measure again.
export class SpeedMeter {
  private last: { at: number; tick: number; loop: number } | undefined;
  private tick = -1;
  private intervals: number[] = [];

  reset(): void { this.last = undefined; this.intervals = []; }

  record(now: number, tick: number, loop: number, minutesPerTick: number | undefined, requested: number): number | undefined {
    const last = this.last, onward = last?.loop === loop && tick === this.tick + 1;
    this.tick = tick;
    // The steps of one picture (step-burst.ts) come close together: they count as one interval, shared among them.
    if (onward && now - last.at < SAME_PICTURE_MS) return runningSpeed(minutesPerTick, requested, this.intervals);
    this.last = { at: now, tick, loop };
    if (!onward) { this.intervals = []; return undefined; }
    this.intervals.push((now - last.at) / (tick - last.tick));
    if (this.intervals.length > SPEED_WINDOW) this.intervals.shift();
    return runningSpeed(minutesPerTick, requested, this.intervals);
  }
}

// A speed control's words for the chosen speed, saying when the clock runs slower than chosen.
export function speedLabel(speed: number, running: number | undefined): string {
  return running === undefined ? formatSpeedOption(speed) : `${formatSpeedOption(speed)}, running at ${running}× (as fast as this world can step)`;
}
