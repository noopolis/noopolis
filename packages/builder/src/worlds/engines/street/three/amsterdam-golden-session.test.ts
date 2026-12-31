// The Amsterdam golden for its compiled live session.
// city-golden-test-support.ts says how to take new values.
import { describe, expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/cities/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { goldenCheck, hash, type Golden } from "./city-golden-test-support.ts";

const GOLDEN: Golden = {
  // Updated for the tree register's trees (drawn as instances, out of the tiles) and the Nieuwe Kerk and Zuiderkerk.
  // Updated for real baked GVB transit lines (13 lines, 37 transfer hubs), resident travel traits,
  // goal actors with personal indoor standing spots, and removal of synthetic district stop/track furniture.
  // The preset uses workplace meeting rooms and reuses the Rembrandtplein interchange as a population gateway.
  // Errand drivers never take an open square as their home curb, and its visitors stand on spots around its middle.
  // Car links carry class r, so the compiled session is larger.
  // Lines run their full peak-headway fleets, a quarter of planners keep to trams and buses, and each tram direction
  // keeps its own track of a double track.
  // Every city with cohorts runs them as group flows (navigation.flow_groups).
  // Trams ride the drawn tracks' curves to within a centimetre, so their courses keep more points.
  // The preset runs the centre's real daytime 230,000 with its outings declared as data (CBS ODiN hours), and
  // commuters who arrive on a square park their cars in garages. A tram turning at a terminus crosses to its other
  // track along the rails, so its courses keep those points.
  // A third of the trips go by bike (onderzoek.amsterdam.nl 2024): riders ride OSM cycleways, cycle lanes and
  // residential streets, stop at the signals there and park at OSM bike racks and kerbside stands. Links carry their
  // cycle kind so riders keep to cycleways, which now stay ridden wherever they clear a tram bed by a rider's width.
  // The walk network from before the kerb series keeps far fewer walk nodes in the session; the road plan is
  // baked against the regional rail stops, and walk links along the Centraal tram loop step off its tracks. Commuters
  // who start parked in the city lots fill half of each lot, leaving the rest to cross-town drivers. Walk chords
  // through a carriageway step out to the kerb, keeping only the points that turn. Export-only agent fields leave the
  // session (5b4f6cdf7). The crowd adds up to its cited 230,000: 84,000 commuters, and residents counting the 3,200
  // who leave by train. Places furnished as their own kind seat their staff and lay out their guests' places.
  // The centre requests v1 member observations. Retail and bank staff have workplaces, and local errands
  // use mapped shops. Broader shopping hours and staggered arrivals match four weekday morning counters.
  // Local errands use multiple doors, two-way demand and shorter departure windows.
  // Six weekday counters and the walking time budget now govern errands and departures.
  // Café fixtures use their measured dimensions in metres.
  // Retaken with the bridge piers and building drift fixes in the map.
  // The actual doorway is single file, while the approach has room to queue.
  // The regional rail destination has its own off-map pose, reachable by train.
  // Habitual rail passengers change at their declared station on each cross-boundary trip.
  // Untimed connecting trips reach the station ahead of the first appointment in the window.
  // Sleeping partners no longer schedule conversation.
  // Grouped walkers take turns at short crossings. The navigation sidecar now includes their alternating discs.
  // Bulletins reach crowd homes, listed in the settings (c2a616122), and each resident's opening wake is read from
  // their own day and id rather than their order (9123cac0b). Walk node heights stay out of the session's identity.
  // Surface rail waiting poses at Centraal (3 lines x 2 directions) sit on mapped platforms at y=0.82 clear of tracks
  // without invalidating baked road stop obstacle hashes. Session input also carries per-stop transit dwell_ticks
  // across all 16 services and metric office desk seat walk nodes while keeping roadSections, signals and openings intact.
  // Opening mid-day splits 228 cohorts into 470 and records journeys already under way (#126).
  // Multi-mode opening transfers, planner latency shift, and 8h return give-up on inbound visitors drop stranded
  // overnight Dam Square cohorts to zero (425 cohorts, 2,992,893 bytes); #170 keeps waiting transit riders on their
  // way (448 cohorts, 3,037,805 bytes) and #174 adds all-day street traffic metadata (+1,398 bytes, 3,039,203 bytes).
  // Re-homing portal-starting cyclists onto compact rack-to-rack all-day round-trip waves trims stranded portal
  // anchors (-174,776 bytes, 2,864,427 bytes), and kerb parking places, street half-widths and bus line metadata
  // (#190) bring the session to 2,909,332 bytes while keeping roadSections, signals, nav.links and nav.openings intact.
  // Riders under way at the opening ride on from racks along their trip (-88 bytes).
  // Changes from main since then, last the moved bus stops and waiting places of #216 (+13 bytes in all).
  sessionBytes: 2909257,
  session: "252a0fdbac455d5b",
};

const CENTRAAL_RAIL_POSES: Record<string, readonly [number, number, number]> = {
  "line-ic-direct": [220.2808, 0.82, -258.2857],
  "line-ic-schiphol": [235.8483, 0.82, -283.2373],
  "line-sprinter-zaandam": [227.5787, 0.82, -271.1368],
};

describe("Amsterdam golden: session", () => {
  const project = validateSociety(amsterdamSociety());
  const check = goldenCheck("Amsterdam session", GOLDEN);

  it("compiles the same session", () => {
    const prepared = prepareSession(project);
    check("sessionBytes", prepared.key?.length ?? 0);
    check("session", hash(prepared.key ?? prepared.error));

    const input = prepared.input;
    expect(input).toBeDefined();
    for (const [lineId, expectedPose] of Object.entries(CENTRAAL_RAIL_POSES)) {
      const poses = input?.settings.transitStopPoses?.[lineId];
      expect(poses?.["centraal-station"], `${lineId} centraal-station`).toEqual(expectedPose);
      expect(poses?.["centraal-station-r"], `${lineId} centraal-station-r`).toEqual(expectedPose);
    }

    const dwells = input?.stopDwells ?? {};
    expect(Object.keys(dwells).length).toBe(16);
    expect(dwells["line-tram-2"]?.["centraal-station"]).toBeGreaterThan(0);
    expect(dwells["line-ic-direct"]?.["centraal-station"]).toBeGreaterThan(0);

    expect(Object.keys(input?.roadSections ?? {}).length).toBe(2959);
    expect(input?.settings.trafficSignals?.length).toBe(28);
    const navRaw = input?.worldFiles?.["./world-data/navigation.json"];
    expect(typeof navRaw).toBe("string");
    const nav = JSON.parse(navRaw ?? "{}") as { links?: readonly unknown[]; openings?: readonly unknown[] };
    expect(nav.links?.length).toBe(18992);
    expect(nav.openings?.length).toBe(119);
  });
}, 600_000);
