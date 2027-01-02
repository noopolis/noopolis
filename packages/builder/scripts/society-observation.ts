import type { ApplausePlace, CivicView, WeatherNow } from "@noopolis/model";
import type { TravelReceipt } from "../src/simulation/live/index.ts";
import type { MindPlace, Whereabouts, WorldView } from "./society-bodies.ts";
import type { Transit } from "./society-transit.ts";
import { applauseClock } from "./society-public-sound.ts";

export interface WorldObservation {
  travel?: TravelReceipt[];
  time: string;
  minute: number;
  day?: number;
  tick?: number;
  simSecondsPerTick?: number;
  simTimeSec?: number;
  simRate?: number;
  agents: (Whereabouts & { id: string })[];
  transit?: Transit;
  weather?: WeatherNow;
  civic?: CivicView;
  buildings?: Record<string, string>;
}

interface Scene {
  places: MindPlace[];
  calendarPlace?: ApplausePlace | undefined;
  startDate?: string | undefined;
}

/** One clock and environment for the workbench and headless body. Positions
 * come from the caller after removing routine poses from autonomous agents. */
export function observedView(scene: Scene, current: () => WorldObservation | null,
  where: (id: string) => Whereabouts, transit: () => Transit | undefined): WorldView {
  const applause = applauseClock(scene);
  return {
    get time() { return current()?.time ?? ""; },
    get minute() { return current()?.minute ?? 0; },
    get day() { return current()?.day; },
    get tick() { return current()?.tick ?? 0; },
    get simSecondsPerTick() { return current()?.simSecondsPerTick; },
    get simTimeSec() { return current()?.simTimeSec; },
    get simRate() { return current()?.simRate; },
    get applause() {
      const frame = current();
      return frame && frame.minute >= 0 ? applause(frame.minute, frame.day) : undefined;
    },
    places: scene.places, where,
    get transit() { return transit(); },
    get weather() { return current()?.weather; },
    get civic() { return current()?.civic; },
  };
}
