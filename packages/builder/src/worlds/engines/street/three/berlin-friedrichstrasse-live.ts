// The running clocks and the departure screens over the regional platforms of Friedrichstraße station (Detailed look only).
import { renderLook, type RenderLook } from "../../../core/index.ts";
import { selfLit, type TrafficInstance } from "../../../shared/three/index.ts";
import { hallPassings, type HallPass } from "../layout/berlin-friedrichstrasse-passing.ts";
import type { SceneryTrain } from "../layout/street-router-types.ts";
import { BAY, columns, stationFrame, stationPoint, stationYaw, WEST } from "./berlin-friedrichstrasse.ts";
import { buildLiveClockMesh } from "./berlin-hbf-live-boards.ts";
import { buildDepartureBoardMesh } from "./station-departure-board.ts";
import { BERLIN_SBAHN_BOARD_THEME, type DepartureBoardMount } from "./station-departure-themes.ts";
import { toBoardInstance, type StationScreenContext } from "./station-screens-kit.ts";

const DIAL = "#efdf7c", NIGHT_DIAL = "#b3a65c";
/** The posts that carry two screens and a clock, and the tracks to their north and south. */
export const CLOCK_POSTS = [{ u: 2.7, v: 26.5, tracks: ["4", "3"] }, { u: -1.9, v: 45.1, tracks: ["2", "1"] }] as const;
// Where the tracks run at the middle of the hall, metres south of track 6.
const TRACKS = [["4", 20.1], ["3", 32.6], ["2", 37.3], ["1", 50.8]] as const;
// The hanging clocks over the S-Bahn island, whose cases berlin-station-hall.ts draws.
const HALL_CLOCKS = [WEST + 8 * BAY, WEST + 15 * BAY];
const SCREEN = { off: 1.44, high: 3.475, width: 1.54, height: 0.77 };
const THEME = {
  ...BERLIN_SBAHN_BOARD_THEME, housing: "#20262c", face: selfLit("#1c98d8"), headerBar: selfLit("#0f4a78"), sectionBar: selfLit("#2f9ccb"),
  primaryText: selfLit("#f6fbff"), secondaryText: selfLit("#dff2fb"), minuteText: selfLit("#f6fbff"),
  // White letters turn yellow when they shine stronger (calmLetters).
  dayBoost: 1.4,
};

// After dark the eye is used to the lamps of the hall, so the screens shine less.
const NIGHT_THEME = { ...THEME, dayBoost: 0.62 };
const dark = (time: number): boolean => time < 6 * 3600 || time > 19.5 * 3600;

const passes = new WeakMap<SceneryTrain, HallPass | null>();

/** The track on which a through train runs along the regional platforms. */
export function friedrichstrasseTrack(train: SceneryTrain): HallPass | undefined {
  let pass = passes.get(train);
  if (pass === undefined) {
    pass = null;
    for (let along = 0; along < train.path.length && !pass; along += 0.5) {
      const [x, , z] = train.path.atDistance(along).at, [u, v] = stationFrame([x, z]);
      const track = Math.abs(u) < 1 ? TRACKS.find(([, at]) => Math.abs(at - v) < 1.5)?.[0] : undefined;
      if (track) pass = { track, along };
    }
    passes.set(train, pass);
  }
  return pass ?? undefined;
}

function screens(ctx: StationScreenContext): TrafficInstance[] {
  const night = dark(ctx.simSecondsOfDay), trains = hallPassings(ctx.scenery, friedrichstrasseTrack, ctx.renderTick, ctx.tickSeconds);
  return CLOCK_POSTS.flatMap(({ u, v, tracks }) => tracks.map((track, side) => {
    const own = trains.filter((train) => train.track === track);
    // A track without a train of its own tells what comes on the others.
    const listed = own.length ? own : trains.map((train) => ({ ...train, destination: `Gleis ${train.track}: fährt durch` }));
    const mount: DepartureBoardMount = {
      id: `berlin-friedrichstrasse-gl${track}${night ? "-night" : ""}`,
      spec: { stationId: "berlin-friedrichstrasse-regional", platformLabel: `Gleis ${track}`, stopIds: [] },
      at: stationPoint(u, v + (side ? SCREEN.off : -SCREEN.off), SCREEN.high), heading: stationYaw + Math.PI / 2,
      widthMetres: SCREEN.width, heightMetres: SCREEN.height, depthMetres: 0.16, maxEntries: 2, mountStyle: "suspended", layout: "list", theme: night ? NIGHT_THEME : THEME,
    };
    return toBoardInstance(`departure-board/berlin-friedrichstrasse-gl${track}`, mount.at, mount.heading, buildDepartureBoardMesh(mount, listed.slice(0, 2)), false);
  }));
}

/** Everything over the platforms of Friedrichstraße that shows the time or the next trains. */
export function berlinFriedrichstrasseLiveInstances(ctx: StationScreenContext, look: RenderLook = renderLook()): TrafficInstance[] {
  if (look !== "detailed" || ctx.cityId !== "berlin") return [];
  const across = stationYaw + Math.PI / 2, time = ctx.simSecondsOfDay, dial = dark(time) ? NIGHT_DIAL : DIAL;
  const big = buildLiveClockMesh(0.43, time, dial), small = buildLiveClockMesh(0.385, time, dial);
  return [
    ...screens(ctx),
    ...CLOCK_POSTS.map(({ u, v }, i) => toBoardInstance(`friedrichstrasse-clock/post-${i}`, stationPoint(u, v, 4.49), across, big, true)),
    ...HALL_CLOCKS.map((u) => {
      const [north, middle] = columns(u);
      return toBoardInstance(`friedrichstrasse-clock/hall-${u}`, stationPoint(u, (north + middle) / 2 - 0.5, 5.5), across, small, true);
    }),
  ];
}
