// What shows the time or the next through trains in Berlin's authored station halls (Detailed look only).
import { selfLit, type TrafficInstance } from "../../../shared/three/index.ts";
import { hallPassings, type HallPass } from "../layout/berlin-friedrichstrasse-passing.ts";
import type { SceneryTrain } from "../layout/street-router-types.ts";
import type { StationModel } from "./berlin-station-model.ts";
import { buildDepartureBoardMesh } from "./station-departure-board.ts";
import { BERLIN_SBAHN_BOARD_THEME, type DepartureBoardMount, type DepartureBoardTheme } from "./station-departure-themes.ts";
import { toBoardInstance, type StationScreenContext } from "./station-screens-kit.ts";

const DIAL = "#efdf7c", NIGHT_DIAL = "#b3a65c";
const THEME = {
  ...BERLIN_SBAHN_BOARD_THEME, housing: "#20262c", face: selfLit("#1c98d8"), headerBar: selfLit("#0f4a78"), sectionBar: selfLit("#2f9ccb"),
  primaryText: selfLit("#f6fbff"), secondaryText: selfLit("#dff2fb"), minuteText: selfLit("#f6fbff"),
  // White letters turn yellow when they shine stronger (calmLetters).
  dayBoost: 1.4,
};

const isDark = (time: number): boolean => time < 6 * 3600 || time > 19.5 * 3600;

/** The colours of a screen at this time of day: after dark the eye is used to the lamps of the hall, so it shines less. */
export const hallTheme = (theme: DepartureBoardTheme, time: number): DepartureBoardTheme => (isDark(time) ? { ...theme, dayBoost: 0.62 } : theme);

/** The dial of the station clocks at this time of day. */
export const hallDial = (time: number): string => (isDark(time) ? NIGHT_DIAL : DIAL);

/** Tells on which of the `tracks` (their name and how far across the hall they lie) a through train runs, if it does. */
export function trackFinder(frame: StationModel["frame"], tracks: readonly (readonly [string, number])[]): (train: SceneryTrain) => HallPass | undefined {
  const passes = new WeakMap<SceneryTrain, HallPass | null>();
  return (train) => {
    let pass = passes.get(train);
    if (pass === undefined) {
      pass = null;
      for (let along = 0; along < train.path.length && !pass; along += 0.5) {
        const [x, , z] = train.path.atDistance(along).at, [u, v] = frame([x, z]);
        const track = Math.abs(u) < 1 ? tracks.find(([, at]) => Math.abs(at - v) < 1.5)?.[0] : undefined;
        if (track) pass = { track, along };
      }
      passes.set(train, pass);
    }
    return pass ?? undefined;
  };
}

/** Where a pair of screens hangs, and the tracks to their north and south. */
export interface ScreenPost { readonly u: number; readonly v: number; readonly tracks: readonly [string, string] }
export interface ScreenSize { readonly off: number; readonly high: number; readonly width: number; readonly height: number }

/** The screens over the regional platforms, `off` metres to either side of their posts. */
export function regionalScreens(ctx: StationScreenContext, { owner, point, yaw }: StationModel, posts: readonly ScreenPost[], find: (train: SceneryTrain) => HallPass | undefined, size: ScreenSize, theme: DepartureBoardTheme = THEME): TrafficInstance[] {
  const night = isDark(ctx.simSecondsOfDay), trains = hallPassings(ctx.scenery, find, ctx.renderTick, ctx.tickSeconds);
  return posts.flatMap(({ u, v, tracks }, post) => tracks.map((track, side) => {
    const own = trains.filter((train) => train.track === track);
    // A track without a train of its own tells what comes on the others.
    const listed = own.length ? own : trains.map((train) => ({ ...train, destination: `Gleis ${train.track}: fährt durch` }));
    const name = `${owner}-gl${track}${post && posts[post - 1]!.tracks[0] === tracks[0] ? `-${post}` : ""}`;
    const mount: DepartureBoardMount = {
      id: `${name}${night ? "-night" : ""}`,
      spec: { stationId: `${owner}-regional`, platformLabel: `Gleis ${track}`, stopIds: [] },
      at: point(u, v + (side ? size.off : -size.off), size.high), heading: yaw + Math.PI / 2,
      widthMetres: size.width, heightMetres: size.height, depthMetres: 0.16, maxEntries: 2, mountStyle: "suspended", layout: "list", theme: hallTheme(theme, ctx.simSecondsOfDay),
    };
    return toBoardInstance(`departure-board/${name}`, mount.at, mount.heading, buildDepartureBoardMesh(mount, listed.slice(0, 2)), false);
  }));
}
