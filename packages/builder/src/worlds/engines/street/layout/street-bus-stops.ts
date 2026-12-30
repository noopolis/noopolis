// The stops a bus or tram still has to make. The timetable says where and how long; a vehicle that traffic made late
// stands there for the same time when it gets there, and says it is at the stop only while it is.

/** A stop the timetable has reached: its place along the vehicle's path and how long it asks for, in road ticks. */
export interface DueStop {
  readonly stop: unknown; readonly stopName: unknown; readonly from: number;
  at: number; asked: number; stood: number; open: boolean; here: boolean;
}
interface StopPose { readonly stop?: unknown; readonly stopName?: unknown }

/** Follows the timetable: a stop opens when the timetable's vehicle stands at it and closes when that one leaves. */
export function noteStop(stops: DueStop[], pose: StopPose, at: number, tick: number): void {
  const last = stops[stops.length - 1];
  if (!pose.stop) { if (last) last.open = false; return; }
  if (last?.open && last.stop === pose.stop) { last.asked = tick - last.from; return; }
  if (last) last.open = false;
  stops.push({ stop: pose.stop, stopName: pose.stopName, from: tick, at, asked: 0, stood: 0, open: true, here: false });
}

/** After a jump the vehicle is where the timetable has it, so only a stop it stands at now is left. */
export const stopsAfterJump = (stops: readonly DueStop[]): DueStop[] => {
  const last = stops[stops.length - 1];
  return last?.open ? [{ ...last, at: 0, stood: 0 }] : [];
};

/** How far the vehicle may still go before its next stop. */
export const stopAhead = (stops: readonly DueStop[], dist: number): number => stops[0] ? Math.max(0, stops[0].at - dist) : Infinity;

/** Counts the time a standing vehicle spends at its stop, and lets it go when that is as long as the timetable asked. */
export function standAtStop(stops: DueStop[], dist: number, still: boolean, step: number, reach: number): void {
  const next = stops[0];
  if (!next) return;
  next.here = still && Math.abs(next.at - dist) < reach;
  if (next.here) next.stood += step;
  if (!next.open && next.stood >= next.asked - 1e-6) stops.shift();
}

/** What the vehicle says about its stops. */
export const stopWords = (stops: readonly DueStop[]): { stop?: unknown; stopName?: unknown; nextStop?: unknown; nextStopName?: unknown } => {
  const next = stops[0];
  if (!next) return { stop: undefined, stopName: undefined };
  return next.here ? { stop: next.stop, stopName: next.stopName } : { stop: undefined, stopName: undefined, nextStop: next.stop, nextStopName: next.stopName };
};
