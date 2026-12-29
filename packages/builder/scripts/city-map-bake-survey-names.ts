// The street name plates of a surveyed city: at every crossing one post with the names of two of its streets, each plate
// along its own street. The post is the one the survey measured for names, else a lamp or mast near the corner, else one
// of its own by the kerb. Metres from the map's north-west corner.
import { NAME_STEP } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { Placed } from "./city-map-bake-survey-objects.ts";

export interface NamedLine { name: string; points: readonly Point2[] }
export interface NameWorld {
  /** Poles the survey measured with name plates, and lamps and masts with nothing on them. */
  measured: readonly Point2[];
  poles: readonly Point2[];
  /** Whether a post of its own stands clear on the pavement by a kerb. */
  free: (at: Point2) => boolean;
  /** Whether a plate's far end hangs clear: over no road and in no house or tree. */
  hangs: (at: Point2) => boolean;
}
interface Crossing { at: Point2; streets: { name: string; along: Point2 }[] }
const REACH = 26, SAME = 45, LONG = [1.7, 1.2, .7];
const gap = (a: Point2, b: Point2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Where streets of different names meet, each pair of names once within a wide crossing. */
export function crossings(lines: readonly NamedLine[]): Crossing[] {
  const nodes = new Map<string, { at: Point2; ways: Map<string, Point2> }>();
  for (const { name, points } of lines) points.forEach((at, i) => {
    const key = at.map((v) => v.toFixed(1)).join(), node = nodes.get(key) ?? { at, ways: new Map<string, Point2>() }, to = points[i + 1] ?? points[i - 1]!;
    const long = gap(at, to) || 1;
    if (!node.ways.has(name)) node.ways.set(name, [(to[0] - at[0]) / long, (to[1] - at[1]) / long]);
    nodes.set(key, node);
  });
  const out: Crossing[] = [];
  for (const { at, ways } of nodes.values()) {
    const all = [...ways].map(([name, along]) => ({ name, along }));
    // Of three names the two whose streets cross most squarely.
    const pairs = all.flatMap((a, i) => all.slice(i + 1).map((b) => ({ streets: [a, b], square: Math.abs(a.along[0] * b.along[1] - a.along[1] * b.along[0]) })));
    const best = pairs.sort((a, b) => b.square - a.square)[0];
    if (!best) continue;
    const same = out.some((other) => gap(other.at, at) < SAME && best.streets.every(({ name }) => other.streets.some((street) => street.name === name)));
    if (!same) out.push({ at, streets: best.streets });
  }
  return out;
}

/** The plates with their posts, the names they show, and how many crossings found no place. */
export function namePlates(lines: readonly NamedLine[], { measured, poles, free, hangs }: NameWorld): { placed: Placed[]; names: string[]; counts: Record<string, number> } {
  const placed: Placed[] = [], names = [...new Set(lines.map(({ name }) => name))].sort(), used = new Set<Point2>(), counts: Record<string, number> = {};
  const count = (what: string): void => { counts[what] = (counts[what] ?? 0) + 1; };
  const nearest = (all: readonly Point2[], at: Point2): Point2 | undefined => all.filter((p) => gap(p, at) < REACH && !used.has(p)).sort((a, b) => gap(a, at) - gap(b, at))[0];
  const shown = new Set<string>();
  for (const { at, streets } of crossings(lines)) {
    // A plate runs along its street from the post, away from the crossing if it can.
    const yaws = (post: Point2): number[] | undefined => {
      const all = streets.map(({ along: [x, z] }) => {
        const out = Math.sign((post[0] - at[0]) * x + (post[1] - at[1]) * z) || 1;
        return [out, -out].map((side): Point2 => [x * side, z * side]).find(([a, b]) => LONG.every((d) => hangs([post[0] + a * d, post[1] + b * d])));
      });
      return all.every((way) => way) ? all.map((way) => Math.atan2(way![1], way![0])) : undefined;
    };
    const rings = Array.from({ length: 24 }, (_, i) => 4 + i * .75).flatMap((r) => Array.from({ length: 36 }, (_, k): Point2 => [at[0] + r * Math.cos(k * Math.PI / 18), at[1] + r * Math.sin(k * Math.PI / 18)]));
    const known = nearest(measured, at), own = rings.find((p) => free(p) && yaws(p));
    const pole = nearest(poles.filter((p) => gap(p, at) < (own ? gap(own, at) + 4 : REACH) && yaws(p)), at);
    const post = known && yaws(known) ? known : pole ?? own;
    if (!post) { count("crossings without a place for their names"); continue; }
    used.add(post);
    const stands = post !== pole;
    count(post === known ? "name posts as measured" : stands ? "name posts of their own" : "name plates' lamps and masts");
    yaws(post)!.forEach((yaw, i) => {
      shown.add(streets[i]!.name);
      placed.push({ kind: "name", at: post, yaw, detail: names.indexOf(streets[i]!.name) * NAME_STEP + (i ? 2 : +stands) });
    });
  }
  const kept = names.filter((name) => shown.has(name));
  return { placed: placed.map((item) => ({ ...item, detail: kept.indexOf(names[Math.floor(item.detail / NAME_STEP)]!) * NAME_STEP + item.detail % NAME_STEP })), names: kept, counts };
}
