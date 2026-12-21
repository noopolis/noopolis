// The live sky event: the whole weather reading of each settled frame, its daylight level and the clock's day and
// minute. The playback sends it (timeline/mind-bridge.ts) and the weather office logs it (world-pane/forecast-log.ts).
// It is apart from the live frame event, whose weather minds read, so minds never see more than before.
import { civicMoment, type CivicMoment } from "@noopolis/model";

export const LIVE_SKY_EVENT = "noopolis-live-sky";

export interface LiveSky<W> { projectId: string; tick: number; moment: CivicMoment; weather: W; light?: number }

/** One frame's sky event detail: the clock moment is the session's start minute plus its ticks. */
export function liveSky<W>(projectId: string, tick: number, startMinute: number, minutesPerTick: number | undefined, weather: W, light?: number): LiveSky<W> {
  return { projectId, tick, moment: civicMoment(startMinute + tick * (minutesPerTick ?? 1 / 60)), weather, ...(light !== undefined && { light }) };
}
