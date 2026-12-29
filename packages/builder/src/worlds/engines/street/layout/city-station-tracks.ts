// The two tracks of a line whose ways out and back stop at different platforms. The map's course of the line is the
// track out; the track back is followed on the mapped rails through every station of the line. Pure geometry.
import type { DecodedTransitStop } from "./city-transit-format.ts";
import { cityMap, type CityMap } from "./city-map-data.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { trackFollower, type RailFollower } from "./city-rail-follow.ts";
import { cityTransit } from "./city-transit-data.ts";
import { sliceLineSegments } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

interface Known {
  /** A point of the track back, at a station where the real track is known. */
  readonly at: Point2;
  /** The two tracks are told apart at this station only: elsewhere the line runs as any other. */
  readonly here?: true;
}

// The mapped course of the Stadtbahn is track 6 of Friedrichstraße, towards the west; the trains to the east use track 5.
const TRACK_5 = { at: [-310.7, -80.77] } satisfies Known;

const KNOWN: Readonly<Record<string, Readonly<Record<string, Known>>>> = {
  berlin: { s3: TRACK_5, s5: TRACK_5, s7: TRACK_5, s9: TRACK_5 },
  // The mapped courses are tracks 5 and 6 of Tokyo station, towards the south; the trains to the north use 4 and 3.
  tokyo: { "jr-jy": { at: [-20.97, -0.88] }, "jr-jk": { at: [-26.43, -2.32] } },
  // The platforms towards Nation at Passy and towards Bobigny at Gare d'Austerlitz.
  paris: { m6: { at: [-1929.96, -195.9], here: true }, m5: { at: [512.81, 513.04], here: true } },
};

export interface StationTracks {
  /** The courses between the stops, from the line's first stop to its last. */
  readonly out: readonly (readonly Point2[])[];
  /** The courses between the stops, from the line's last stop back to its first. */
  readonly back: readonly (readonly Point2[])[];
  /** Where the trains stand on the way back, in the order of the line's stops. */
  readonly stops: readonly Point2[];
  /** The rails themselves, each in the order its trains run: where these change tracks, all cars of a train follow. */
  readonly rails: { readonly out: readonly Point2[]; readonly back: readonly Point2[] };
}

interface TrackLine { readonly id: string; readonly mode: string; readonly points: readonly Point2[]; readonly stops: readonly DecodedTransitStop[] }
interface Station { readonly at: Point2; readonly u: Point2 }

/** How far to the right of a mapped course its trains run where nothing tells the two tracks apart, per unit of scale. */
export const RAIL_OFFSET = 0.55;

const STEP = 2;
// Further than this from the last step's track is another track: neighbours lie at least 1.4 units apart.
const DRIFT = 0.8;
// The way back never joins the track out, so a switch between the two is passed over.
const APART = 1;
// A line turns round at its first and last stop on one track, so there the way back starts and ends beside the course
// and changes tracks between the stations, past the bridges there that carry each track on a deck of its own.
const TURN = 85, CHANGE = 50;
// A single station has its own tracks this far to each side of the known point, and changes back over this length.
const STAND = 32, PART = 90;
// A society on a part of the city may have the line without the known station.
const REACH = 25;

const traced = new WeakMap<TrackLine, StationTracks | null>();

/** The two mapped tracks of a line of a city, or undefined where one course serves both ways. */
export function stationTracks(cityId: string, line: TrackLine): StationTracks | undefined {
  const known = KNOWN[cityId]?.[line.id];
  if (!known) return undefined;
  let track = traced.get(line);
  if (track === undefined) traced.set(line, track = trace(cityMap(cityId), line, known) ?? null);
  return track ?? undefined;
}

const followers = new WeakMap<StationTracks, { out: RailFollower; back: RailFollower; way: readonly Station[] }>();

/** Follows the track a train of a service runs on, by the way it heads; undefined where the mapped rails alone tell it. */
export function serviceTrack(cityId: string, service: unknown, x: number, z: number, heading: number): RailFollower | undefined {
  const id = typeof service === "string" ? service.replace(/^line-/, "") : undefined;
  if (!id || !KNOWN[cityId]?.[id]) return undefined;
  const line = cityTransit(cityId)?.lines.find((other) => other.id === id), tracks = line && !line.underground ? stationTracks(cityId, line) : undefined;
  if (!tracks) return undefined;
  let known = followers.get(tracks);
  if (!known) followers.set(tracks, known = { out: trackFollower(tracks.rails.out), back: trackFollower(tracks.rails.back), way: stationsAlong(tracks.rails.out) });
  let best = Infinity, along = 0;
  for (const { at, u } of known.way) {
    const away = Math.hypot(at[0] - x, at[1] - z);
    if (away < best) { best = away; along = u[0] * Math.cos(heading) + u[1] * Math.sin(heading); }
  }
  return best > REACH ? undefined : along < 0 ? known.back : known.out;
}

function stationsAlong(points: readonly Point2[]): Station[] {
  const out: Station[] = [];
  let ahead = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-6) continue;
    const u: Point2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    for (; ahead <= length; ahead += STEP) out.push({ at: [a[0] + u[0] * ahead, a[1] + u[1] * ahead], u });
    ahead -= length;
    if (i === points.length - 1) out.push({ at: b, u });
  }
  return out;
}

/** How far to the right of the course each rail crosses a station's cross-section. */
function railsAcross(rails: readonly { readonly points: readonly Point2[]; readonly box: readonly number[] }[], { at, u }: Station): number[] {
  const out: number[] = [];
  for (const { points, box } of rails) {
    if (at[0] < box[0]! - REACH || at[0] > box[1]! + REACH || at[1] < box[2]! - REACH || at[1] > box[3]! + REACH) continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      const from = (a[0] - at[0]) * u[0] + (a[1] - at[1]) * u[1], to = (b[0] - at[0]) * u[0] + (b[1] - at[1]) * u[1];
      if (from <= 0 === to <= 0) continue;
      const t = from / (from - to), x = a[0] + (b[0] - a[0]) * t - at[0], z = a[1] + (b[1] - a[1]) * t - at[1];
      out.push(z * u[0] - x * u[1]);
    }
  }
  return out;
}

const smooth = (t: number): number => { const s = Math.min(1, Math.max(0, t)); return s * s * (3 - 2 * s); };

function trace(map: CityMap, line: TrackLine, { at: known, here }: Known): StationTracks | undefined {
  let distance = Infinity, start = 0, side = 0;
  const along = stationsAlong(line.points);
  along.forEach(({ at, u }, i) => {
    const off = Math.hypot(known[0] - at[0], known[1] - at[1]);
    if (off < distance) { distance = off; start = i; side = (known[1] - at[1]) * u[0] - (known[0] - at[0]) * u[1]; }
  });
  if (distance > REACH) return undefined;
  const kind = line.mode === "subway" ? "metro" : "rail", rails = map.rails.filter((rail) => rail.kind === kind).map(({ points }) => {
    const xs = points.map((p) => p[0]), zs = points.map((p) => p[1]);
    return { points, box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
  });
  const right: number[] = [];
  for (const step of [1, -1]) for (let i = start, last = side; i >= 0 && i < along.length; i += step) {
    const near = railsAcross(rails, along[i]!).filter((off) => Math.abs(off) >= APART && Math.abs(off - last) <= DRIFT);
    if (near.length) last = near.reduce((best, off) => Math.abs(off - last) < Math.abs(best - last) ? off : best);
    right[i] = last;
  }
  // How far the trains keep to their own track at each station, against running beside the course.
  const own = (i: number): number => here
    ? smooth((STAND + PART - Math.abs(i - start) * STEP) / PART)
    : smooth((Math.min(i, along.length - 1 - i) * STEP - TURN) / CHANGE);
  // Where trains keep to the left, the common stretches do too, so the two directions never cross each other.
  const beside = RAIL_OFFSET * RESIDENT_SCALE * (side > 0 ? -1 : 1);
  const course = (off: (i: number) => number, common: number): Point2[] => along.map(({ at, u }, i) => {
    const across = common + (off(i) - common) * own(i);
    return [at[0] - u[1] * across, at[1] + u[0] * across];
  });
  const out = course(() => 0, beside), back = course((i) => right[i]!, -beside).reverse();
  // Where both ways share the course, the stop stays the mapped one.
  const ownStop = ({ at }: DecodedTransitStop): boolean => {
    const away = along.map((station) => Math.hypot(station.at[0] - at[0], station.at[1] - at[1]));
    return own(away.indexOf(Math.min(...away))) > 0;
  };
  const stops = [...line.stops].reverse().map((stop) => ownStop(stop) ? { ...stop, at: nearestOn(back, stop.at) } : stop);
  return { out: sliceLineSegments(out, line.stops, 0.1), back: sliceLineSegments(back, stops, 0.1), stops: stops.map((stop) => stop.at).reverse(),
    rails: { out: course(() => 0, 0), back: course((i) => right[i]!, 0).reverse() } };
}

function nearestOn(points: readonly Point2[], at: Point2): Point2 {
  let best = { distance: Infinity, at };
  for (let i = 1; i < points.length; i++) {
    const near = projectOnSegment(at, points[i - 1]!, points[i]!);
    if (near.distance < best.distance) best = { distance: near.distance, at: near.at };
  }
  return best.at;
}
