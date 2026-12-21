// The names a city tour's captions use, read from the design (people, groups) and the scene's transit (lines, stops,
// transfer hubs, the edge of the map). Works for any real city whose transit the layout lowered.
import type { Society } from "@noopolis/model";
import type { StreetTransit } from "../layout/street-scene.ts";
import type { MomentPerson, MomentWorld } from "./city-moments.ts";
import { isMinor } from "@noopolis/model";

// The words a tie between two people is told in, by its type in the design.
const TIES: readonly (readonly [RegExp, string])[] = [[/partner/i, "partner"], [/works with|colleague/i, "colleague"],
  [/cares for|family|parent|child|sibling/i, "family"], [/friend/i, "friend"], [/neighbo/i, "neighbour"]];

const MODE_WORD: Readonly<Record<string, string>> = { tram: "tram", bus: "bus", subway: "metro", ferry: "ferry", train: "train" };

/** How a caption names a line: "tram 12", "metro 52", "the IC Schiphol train". */
export function lineLabel(meta: { ref?: string | undefined; name?: string | undefined; mode: string }): string {
  const word = MODE_WORD[meta.mode] ?? meta.mode, ref = meta.ref?.trim();
  if (meta.mode === "train") return ref ? (/[a-z]/i.test(ref) ? "the " + ref + " train" : "train " + ref) : "the train";
  return ref ? word + " " + ref : meta.name || "the " + word;
}

// A line's stops in running order, by id, without the ids of the way back ("-r").
const forward = (names: ReadonlyMap<string, string>): string[] => [...names.keys()].filter(id => !id.endsWith("-r"));

/** The parts of a scene's transit the captions read. */
export type MomentTransit = Pick<StreetTransit, "names" | "lines" | "hubs" | "edgeStops" | "stopPoses">;

export function momentWorld(project: Society, transit: MomentTransit | undefined): MomentWorld {
  // Where someone works: their work place, else the first group they belong to that is not a household.
  const households = new Set(project.teams.filter(t => t.groupType === "Household").map(t => t.id));
  const people = new Map<string, MomentPerson>(project.people.map(p => [p.id,
    { name: p.name, work: p.work ?? p.teamIds.find(id => !households.has(id)), child: isMinor(p), role: p.role, story: p.story,
      home: p.teamIds.find(id => households.has(id)), trips: p.trips }]));
  // Each tie both ways, in a word.
  const ties = new Map<string, string>();
  for (const r of project.relations ?? []) {
    const word = TIES.find(([pattern]) => pattern.test(r.type))?.[1];
    if (!word) continue;
    ties.set(r.from + ">" + r.to, word);
    ties.set(r.to + ">" + r.from, word);
  }
  const groups = new Map(project.teams.map(t => [t.id, { name: t.name, use: t.buildingUse }]));
  // Each stop name with the lines that call there: a stop two lines share is a place to change.
  const servedBy = new Map<string, Set<string>>();
  for (const [service, names] of transit?.names ?? []) for (const name of names.values()) servedBy.set(name, (servedBy.get(name) ?? new Set()).add(service));
  // The next `count` stops of a vehicle heading to `nextStop`, as the frame names them ("-r" on the way back).
  function stopsAhead(service: string, nextStop: string, count: number): string[] {
    const names = transit?.names.get(service);
    if (!names) return [];
    const order = forward(names), back = nextStop.endsWith("-r"), at = order.indexOf(back ? nextStop.slice(0, -2) : nextStop);
    if (at < 0) return [];
    const ahead = back ? order.slice(Math.max(0, at - count + 1), at + 1).reverse() : order.slice(at, at + count);
    return ahead.map(id => (back && names.has(id + "-r") ? id + "-r" : id));
  }
  return {
    person: id => people.get(id),
    place: id => groups.get(id) ?? (transit?.hubs?.get(id) ? { name: transit.hubs.get(id)?.name ?? id, use: "transit" } : undefined),
    line(service) {
      const meta = transit?.lines?.get(service);
      return meta && { label: lineLabel(meta), mode: meta.mode };
    },
    stop: (service, stop) => transit?.names.get(service)?.get(stop),
    stopAt(service, stop) {
      const poses = transit?.stopPoses?.get(service), pose = poses?.get(stop) ?? poses?.get(stop.replace(/-r$/, ""));
      return pose && [pose[0], pose[2]];
    },
    hubAt(place) {
      const at = transit?.hubs?.get(place)?.at;
      return at && [at[0], at[2]];
    },
    tie: (a, b) => ties.get(a + ">" + b),
    edge: (service, stop) => !!transit?.edgeStops?.get(service)?.has(stop),
    stopsAhead,
    transferAhead(service, nextStop, within = 2) {
      const names = transit?.names.get(service);
      return stopsAhead(service, nextStop, within).map(id => names?.get(id)).find((name): name is string => !!name && (servedBy.get(name)?.size ?? 0) > 1);
    },
  };
}
