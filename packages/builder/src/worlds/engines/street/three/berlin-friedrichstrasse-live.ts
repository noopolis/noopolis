// The running clocks and the departure screens over the regional platforms of Friedrichstraße station (Detailed look only).
import { renderLook, type RenderLook } from "../../../core/index.ts";
import type { TrafficInstance } from "../../../shared/three/index.ts";
import { BAY, columns, stationFrame, stationPoint, stationYaw, WEST } from "./berlin-friedrichstrasse.ts";
import { FRIEDRICHSTRASSE_MODEL } from "./berlin-friedrichstrasse-model.ts";
import { hallDial, regionalScreens, trackFinder } from "./berlin-hall-live.ts";
import { buildLiveClockMesh } from "./berlin-hbf-live-boards.ts";
import { toBoardInstance, type StationScreenContext } from "./station-screens-kit.ts";

/** The posts that carry two screens and a clock, and the tracks to their north and south. */
export const CLOCK_POSTS = [{ u: 2.7, v: 26.5, tracks: ["4", "3"] }, { u: -1.9, v: 45.1, tracks: ["2", "1"] }] as const;
// The hanging clocks over the S-Bahn island, whose cases berlin-station-hall.ts draws.
const HALL_CLOCKS = [WEST + 8 * BAY, WEST + 15 * BAY];
const SCREEN = { off: 1.44, high: 3.475, width: 1.54, height: 0.77 };

/** The track on which a through train runs along the regional platforms, by where the tracks lie in the middle of the hall, metres south of track 6. */
export const friedrichstrasseTrack = trackFinder(stationFrame, [["4", 20.1], ["3", 32.6], ["2", 37.3], ["1", 50.8]]);

/** Everything over the platforms of Friedrichstraße that shows the time or the next trains. */
export function berlinFriedrichstrasseLiveInstances(ctx: StationScreenContext, look: RenderLook = renderLook()): TrafficInstance[] {
  if (look !== "detailed" || ctx.cityId !== "berlin") return [];
  const across = stationYaw + Math.PI / 2, time = ctx.simSecondsOfDay, dial = hallDial(time);
  const big = buildLiveClockMesh(0.43, time, dial), small = buildLiveClockMesh(0.385, time, dial);
  return [
    ...regionalScreens(ctx, FRIEDRICHSTRASSE_MODEL, CLOCK_POSTS, friedrichstrasseTrack, SCREEN),
    ...CLOCK_POSTS.map(({ u, v }, i) => toBoardInstance(`friedrichstrasse-clock/post-${i}`, stationPoint(u, v, 4.49), across, big, true)),
    ...HALL_CLOCKS.map((u) => {
      const [north, middle] = columns(u);
      return toBoardInstance(`friedrichstrasse-clock/hall-${u}`, stationPoint(u, (north + middle) / 2 - 0.5, 5.5), across, small, true);
    }),
  ];
}
