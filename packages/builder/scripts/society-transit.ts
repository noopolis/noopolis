// Riding the city's lines in a mind run (TOOLS_DESIGN.md section 4). Simfile boards and lets riders off through its
// generic board and leave acts; this file is what a mind sees of that: the lines that board where it stands, the
// vehicle it rides as a room (every bus and train carries the boardable-vehicle bundle), and the stop it stands at.

import type { AgentState } from "./society-world-types.ts";

/** A rider's ride on the last frame: its line, its vehicle, the stop it boarded at and the one the vehicle stands at. */
export interface Riding { line: string; vehicle?: string; board?: string | undefined; stop?: string | undefined; stage?: string | undefined }

/** A line that boards at a place: each place it leads to, with the stop to wait at and the ticks from door to door. */
export interface PlaceLine { line: string; name: string; to?: Record<string, { stop: string; ticks: number }> }
/** The lines that board at each place, and every line's stop names (from the compiled world). */
export interface Transit { lines: Record<string, PlaceLine[]>; stops: Record<string, Record<string, string>> }

export const NO_TRANSIT: Transit = { lines: {}, stops: {} };

/** Aboard and riding, past the walk to the stop and the wait for the vehicle. */
export const aboard = (riding: Riding | undefined): riding is Riding & { vehicle: string } => riding?.stage === "riding" && !!riding.vehicle;

/** The stop a rider may get off at now: one its vehicle stands at, other than the stop it boarded at. */
export const leavableStop = (riding: Riding | undefined): string | undefined =>
  riding && aboard(riding) && riding.stop && riding.stop !== riding.board ? riding.stop : undefined;

export const lineNameOf = (transit: Transit, line: string): string =>
  Object.values(transit.lines).flat().find((entry) => entry.line === line)?.name ?? line;

export const stopNameOf = (transit: Transit, line: string, stop: string): string => transit.stops[line]?.[stop] ?? stop;

/** The vehicle a rider is in, as a place id. */
export const vehicleId = (riding: Riding & { vehicle: string }): string => "vehicle:" + riding.vehicle;

/** Where somebody can be spoken to: the place they are in, or the vehicle they ride. */
export const meetingPlace = (where: { place?: string | undefined; riding?: Riding | undefined }): string | undefined =>
  aboard(where.riding) ? vehicleId(where.riding) : where.place;

/** A reply to a fellow passenger ends a conversational pause but does not
 * change the stop a rider chose. Bind the reminder to this particular ride. */
export function rememberStop(person: AgentState, ride: Riding | undefined, transit: Transit, goal: string, norm: (text: string) => string) {
  if (!goal) return;
  delete person.stopWait;
  if (!aboard(ride) || person.clockWait) return;
  const name = Object.values(transit.stops[ride.line] ?? {}).find(s => norm(s) === norm(goal));
  if (name) person.stopWait = { vehicle: ride.vehicle, line: ride.line, name };
}

/** Stops wake a passenger who waits for one. Somebody who got aboard and has decided nothing yet
 * thinks of their stop once, when they have found their place. */
export function seatThoughts(hash: (text: string) => number) {
  const rides = new Map<string, { vehicle: string; dueSec: number }>();
  return {
    due(id: string, ride: Riding | undefined, person: AgentState, now: number): boolean {
      if (!aboard(ride)) { rides.delete(id); return false; }
      const seen = rides.get(id);
      if (seen?.vehicle !== ride.vehicle) {
        rides.set(id, { vehicle: ride.vehicle, dueSec: now + 35 + hash(id + "/seat/" + ride.vehicle) % 16 });
        return false;
      }
      if (person.waitingFor || person.stopWait || person.clockWait) seen.dueSec = Infinity;
      return now >= seen.dueSec;
    },
    /** Any decision aboard is a chance to choose the stop. */
    decided(id: string) { const ride = rides.get(id); if (ride) ride.dueSec = Infinity; },
    clear() { rides.clear(); },
  };
}

export function visitStop(person: AgentState, ride: Riding | undefined, transit: Transit, sleeping: boolean, norm: (text: string) => string) {
  if (ride) person.boarding = undefined;
  const goal = person.stopWait;
  if (goal && (sleeping || !aboard(ride) || ride.vehicle !== goal.vehicle || ride.line !== goal.line)) {
    if (person.waitingFor && norm(person.waitingFor) === norm(goal.name)) person.waitingFor = undefined;
    delete person.stopWait;
  }
  const stop = leavableStop(ride);
  if (!stop || !aboard(ride)) { delete person.stopSeen; return; }
  const seen = person.stopSeen;
  if (seen?.stop === stop && seen.vehicle === ride.vehicle && seen.line === ride.line) return;
  const { vehicle, line } = ride;
  person.stopSeen = { vehicle, line, stop };
  const name = stopNameOf(transit, line, stop);
  const waiting = !!person.waitingFor && norm(person.waitingFor) === norm(name);
  const requested = person.stopWait?.name === name;
  if (waiting) person.waitingFor = undefined;
  if (requested) delete person.stopWait;
  return { line, name, notify: !sleeping && (waiting || requested) };
}
