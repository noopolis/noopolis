import { outdoorChoices, outdoorSeconds } from "./society-outdoor.ts";
// Work that no list of household actions knows: one person, one station, a name for the act and a believable time.
// The world settles reach, place and time only. It never judges what the work is or whether it succeeds.
import type { HomeTask } from "./society-task-state.ts";
import type { Acted } from "./society-world-types.ts";
import type { World } from "./society-world.ts";
import type { SessionLength } from "./personal-types.ts";

const stations: Readonly<Record<string, readonly string[]>> = {
  kitchen: ["table", "stove"], "living room": ["desk", "sofa", "window"], bedroom: ["bed"], bathroom: ["sink"],
};

/** Where this person can do some work here. Away from home that is the own post. Customers of a shop have none. */
export function openStations(world: World, id: string): readonly string[] {
  const place = world.placeOf(id), zone = world.zoneOf(id);
  if (!place || world.of(id).outside) return [];
  if (place.kind === "home") return stations[zone ?? ""] ?? [];
  return world.isStaff(id, place) || world.fixed(id) || place.kind === "work" && !world.shopFloor(place) ? [world.of(id).spot ?? place.setup.spots[0]?.name ?? "counter"] : [];
}

export interface Seat { thing: string; free: number; takenBy?: readonly string[] }
/** The same, seen by this person: without what others visibly use, and with the time an own paused act still needs. */
export function openPlaces(world: World, id: string, seats: readonly Seat[] = []) {
  const place = world.placeOf(id), taken = world.workInSight(id).exclusive;
  return { home: place?.kind === "home",
    stations: openStations(world, id).filter(t => !taken.has(t) && !seats.some(s => s.thing === t && !s.free && !s.takenBy?.includes(id))),
    remaining: (prop: string, action: string) => world.workProgress.remaining({ agent: id, place: place?.id ?? "", room: world.roomOf(id) ?? "", prop, action }, world.seconds()) };
}

interface Hooks {
  sessionLength?: SessionLength;
  onHomeAction?: (task: Omit<HomeTask, "startedSec">) => void;
  checkHomeAction?: (agent: string, place: string, prop: string, action: string) => string | undefined;
}
export function startOpenWork(world: World, id: string, thing: string, said: string, acted: Acted, hooks?: Hooks): string | undefined {
  const session = hooks?.sessionLength, place = world.placeOf(id);
  if (!session?.open || session.action !== said || !place || !hooks?.onHomeAction) return;
  if (!openStations(world, id).includes(thing)) return "You cannot do that here.";
  const other = session.with;
  if (other && !world.inSight(id, other)) return world.nameOf(other) + " is not here.";
  const busy = hooks.checkHomeAction?.(id, place.id, thing, said);
  if (busy) return busy;
  const home = place.kind === "home", room = home ? world.roomOf(id) ?? "" : "", zone = home ? world.zoneOf(id) : undefined;
  const work = { agent: id, place: place.id, room, prop: thing, action: said };
  const period = world.workProgress.begin(work, world.seconds(), session.durationSec, false), taskId = "task-" + (world.record.length + 1);
  world.log("used", { agent: id, thing, action: said, place: place.id, room, ...(zone && zone !== room && { zone }), open: true, ...(session.easy && { easy: true }), ...(other && { with: other }), ...period, taskId });
  hooks.onHomeAction({ ...work, room: zone ?? room, taskId, durationSec: period.durationSec, open: true, ...(session.easy && { easy: true }), ...(period.resumedFrom && { resumedFrom: period.resumedFrom }) });
  acted(id, said + " at the " + thing);
  return "You start to " + said + " (" + period.durationSec + "s).";
}

export function startOutdoor(world: World, agentId: string, thingName: string, said: string, acted: Acted, hooks?: Hooks) {
  const me = world.of(agentId), place = world.placeOf(agentId);
  if (world.changes.outdoors && thingName === "surroundings" && (said === "stretch" || said === "watch the surroundings")) {
    if (!place || !outdoorChoices(place.setup.space === "open", me).some(o => o.action === said)) return "Stand outside first.";
    if (!hooks?.onHomeAction || world.activeTasks.has(agentId)) return "Finish the current activity first.";
    const durationSec = outdoorSeconds(said, world.walkMps(agentId), world.seconds());
    const task = {agent:agentId, place:place.id, room:world.roomOf(agentId) ?? "", action:said, durationSec, taskId:"task-" + (world.record.length + 1)};
    world.log("used", {...task, thing:thingName});
    hooks.onHomeAction({...task, prop:thingName});
    acted(agentId, said === "stretch" ? "stretches" : "watches the surroundings");
    return "You " + said + ".";
  }
}
