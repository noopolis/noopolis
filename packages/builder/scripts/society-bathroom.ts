import { homeRoomOf } from "./society-home-rooms.ts";
import type { AgentState } from "./society-world-types.ts";
import type { MindPlace } from "./society-bodies.ts";

const wantsDoor = (goal: string) => /^(?:the )?(?:bathroom|toilet|baño)(?: door)?(?: to (?:be |become )?(?:open|free|available))?$/iu.test(goal.trim());

/** Register an interest only after a real refusal and a deliberate wait. A
 * conversation, departure, sleep or change of goal can supersede that wait. */
export function bathroomAccess(
  state: ReadonlyMap<string, AgentState>, placeOf: (id: string) => MindPlace | undefined,
  roomOf: (id: string) => string | undefined, sleeping: (id: string) => boolean,
  wake: (id: string, why: string) => void, seconds: () => number, tick: () => number | undefined,
) {
  const visitors = new Map<string, { home: MindPlace; at: number; tick: number | undefined; waiting: boolean }>();
  const occupied = (home: MindPlace, id: string) => {
    for (const other of state.keys()) {
      if (other !== id && placeOf(other) === home && roomOf(other) === "bathroom" && !sleeping(other)) return true;
    }
    return false;
  };
  const refusal = (id: string) => {
    const home = placeOf(id);
    if (!home || home.kind !== "home" || !occupied(home, id)) return;
    visitors.set(id, { home, at: seconds(), tick: tick(), waiting: false });
    return "The bathroom door is shut. Someone is inside. You can wait for the bathroom.";
  };
  const taken = (id: string) => { const home = placeOf(id); return home?.kind === "home" && occupied(home, id); };
  // No advance knowledge of occupancy, and never suppress a fresh attempt
  // on a later tick or after the other resident has left.
  const choices = (id: string, spots: string[]) => {
    const visit = visitors.get(id);
    if (!visit || visit.tick !== tick() || visit.at !== seconds() || visit.home !== placeOf(id)
      || !occupied(visit.home, id)) return spots;
    return spots.filter(spot => homeRoomOf("home", spot) !== "bathroom");
  };
  const settle = () => {
    for (const [id, visit] of visitors) {
      const agent = state.get(id);
      const age = seconds() - visit.at;
      if (!agent || placeOf(id) !== visit.home || sleeping(id) || agent.outside || roomOf(id) === "bathroom"
        || age < 0 || (!visit.waiting && age > 120)) {
        visitors.delete(id);
        continue;
      }
      if (!wantsDoor(agent.waitingFor ?? "")) {
        if (visit.waiting || agent.waitingFor) visitors.delete(id);
        continue;
      }
      visit.waiting = true;
      if (occupied(visit.home, id)) continue;
      visitors.delete(id);
      agent.waitingFor = undefined;
      // Another resident could enter before the next decision. Report only the sound.
      agent.notes = [...agent.notes, "You heard the bathroom door open."].slice(-12);
      wake(id, "bathroom door opened");
    }
  };
  function saved(id:string) {
    const visit=visitors.get(id);
    return visit && {at:visit.at,waiting:visit.waiting,home:visit.home.id};
  }
  function restore(id:string,visit:NonNullable<ReturnType<typeof saved>>) {
    const home=placeOf(id);
    if(home?.kind==="home" && home.id===visit.home) visitors.set(id,{...visit,home,tick:undefined});
  }
  return { saved, restore, refusal, taken, choices, settle, reset: () => visitors.clear() };
}
