// The running clocks and the departure screens of Alexanderplatz station (Detailed look only).
import { renderLook, type RenderLook } from "../../../core/index.ts";
import { selfLit, type TrafficInstance } from "../../../shared/three/index.ts";
import { computePlatformDepartures, type PlatformDepartureSpec } from "../layout/station-departures.ts";
import { ALEXANDERPLATZ_MODEL } from "./berlin-alexanderplatz-model.ts";
import { hallTheme, regionalScreens, trackFinder } from "./berlin-hall-live.ts";
import { buildLiveClockMesh } from "./berlin-hbf-live-boards.ts";
import { BERLIN_TERMINI } from "./city-departure-boards.ts";
import { buildDepartureBoardMesh } from "./station-departure-board.ts";
import { BERLIN_SBAHN_BOARD_THEME, type DepartureBoardMount } from "./station-departure-themes.ts";
import { toBoardInstance, type StationScreenContext } from "./station-screens-kit.ts";

/** The frames that carry two screens and a clock (blender/berlin_alexanderplatz_fittings.py): the S-Bahn's to the north, the regional trains' to the south. */
export const SBAHN_FRAMES = [{ u: 26, v: -8.2 }, { u: -30, v: -8.6 }] as const;
export const REGIONAL_FRAMES = [{ u: 24.5, v: 8.75, tracks: ["2", "1"] }, { u: -30, v: 8.4, tracks: ["2", "1"] }] as const;
// The flat screens of today: white lines on navy.
const THEME = {
  ...BERLIN_SBAHN_BOARD_THEME, housing: "#1b2027", face: selfLit("#15236a"), headerBar: selfLit("#0e1848"), sectionBar: selfLit("#22348c"),
  primaryText: selfLit("#f6f8ff"), secondaryText: selfLit("#d9e0f4"), minuteText: selfLit("#f6f8ff"), emptyText: selfLit("#d9e0f4"), dayBoost: 1.4,
};
const DIAL = "#eeeee6";
const SCREEN = { off: 2.9, high: 4.6, width: 2.1, height: 0.68 }, CLOCK_HIGH = 4.62;

/** The track on which a through train runs, by where the tracks lie in the middle of the hall. */
export const alexanderplatzTrack = trackFinder(ALEXANDERPLATZ_MODEL.frame, [["2", 2.2], ["1", 14.9]]);

const VIA: Readonly<Record<string, readonly [west: readonly [string, string], east: readonly [string, string]]>> = {
  "line-s3": [["Hackescher Markt - Friedrichstrasse - Berlin Hbf -", "Zoologischer Garten - Charlottenburg - Westkreuz"], ["Jannowitzbrucke - Ostbahnhof - Ostkreuz -", "Karlshorst - Kopenick - Friedrichshagen"]],
  "line-s5": [["Hackescher Markt - Friedrichstrasse - Berlin Hbf -", "Bellevue - Zoologischer Garten - Charlottenburg"], ["Jannowitzbrucke - Ostbahnhof - Ostkreuz -", "Lichtenberg - Mahlsdorf - Hoppegarten"]],
  "line-s7": [["Hackescher Markt - Friedrichstrasse - Berlin Hbf -", "Zoologischer Garten - Westkreuz - Wannsee"], ["Jannowitzbrucke - Ostbahnhof - Ostkreuz -", "Lichtenberg - Springpfuhl - Marzahn"]],
  "line-s9": [["Hackescher Markt - Friedrichstrasse - Berlin Hbf -", "Zoologischer Garten - Charlottenburg - Westkreuz"], ["Jannowitzbrucke - Ostbahnhof - Ostkreuz -", "Treptower Park - Schoneweide - Adlershof"]],
};

const sbahnSpec = (track: string, stopId: string): PlatformDepartureSpec => ({
  stationId: ALEXANDERPLATZ_MODEL.owner, platformLabel: `Gl. ${track}`, stopIds: [stopId], services: Object.keys(VIA),
  formatService: (service) => {
    const way = stopId.endsWith("-r") ? 1 : 0;
    return { line: service.replace("line-", "").toUpperCase(), destination: BERLIN_TERMINI[service]?.[way] ?? "S-Bahn", viaLines: VIA[service]?.[way] };
  },
});
const SBAHN_TRACKS = [sbahnSpec("4", "alexanderplatz"), sbahnSpec("3", "alexanderplatz-r")];

function sbahnScreens(ctx: StationScreenContext): TrafficInstance[] {
  const { point, yaw, owner } = ALEXANDERPLATZ_MODEL;
  const dark = hallTheme(THEME, ctx.simSecondsOfDay) !== THEME;
  return SBAHN_TRACKS.flatMap((spec, side) => {
    const next = computePlatformDepartures(spec, ctx.services ?? {}, ctx.vehicles, ctx.renderTick, ctx.tickSeconds, 1);
    return SBAHN_FRAMES.map(({ u, v }, i) => {
      const mount: DepartureBoardMount = {
        id: `${owner}-gl${4 - side}-${i}${dark ? "-night" : ""}`, spec, at: point(u, v + (side ? SCREEN.off : -SCREEN.off), SCREEN.high), heading: yaw + Math.PI / 2,
        widthMetres: SCREEN.width, heightMetres: SCREEN.height, depthMetres: 0.19, maxEntries: 1, mountStyle: "suspended", layout: "db-lcd", theme: hallTheme(THEME, ctx.simSecondsOfDay),
      };
      return toBoardInstance(`departure-board/${owner}-gl${4 - side}-${i}`, mount.at, mount.heading, buildDepartureBoardMesh(mount, next), false);
    });
  });
}

/** Everything over the platforms of Alexanderplatz that shows the time or the next trains. */
export function berlinAlexanderplatzLiveInstances(ctx: StationScreenContext, look: RenderLook = renderLook()): TrafficInstance[] {
  if (look !== "detailed" || ctx.cityId !== "berlin") return [];
  const { point, yaw } = ALEXANDERPLATZ_MODEL, clock = buildLiveClockMesh(0.32, ctx.simSecondsOfDay, DIAL);
  return [
    ...sbahnScreens(ctx),
    ...regionalScreens(ctx, ALEXANDERPLATZ_MODEL, REGIONAL_FRAMES, alexanderplatzTrack, SCREEN, THEME),
    ...[...SBAHN_FRAMES, ...REGIONAL_FRAMES].map(({ u, v }, i) => toBoardInstance(`alexanderplatz-clock/${i}`, point(u, v, CLOCK_HIGH), yaw + Math.PI / 2, clock, true)),
  ];
}
