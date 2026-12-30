import type { AgentState } from "./society-world-types.ts";
import type { WorldPlace } from "./society-world.ts";

const wantsDoor = (goal: string) => /^(?:the )?(?:bathroom|toilet|baño)(?: door)?(?: to (?:be |become )?(?:open|free|available))?$/iu.test(goal.trim());

/** Register an interest only after a real refusal and a deliberate wait. A
 * conversation, departure, sleep or change of goal can supersede that wait. */
export function bathroomAccess(
  state: ReadonlyMap<string, AgentState>, placeOf: (id: string) => WorldPlace | undefined,
  roomOf: (id: string) => string | undefined, sleeping: (id: string) => boolean,
  wake: (id: string, why: string) => void, seconds: () => number,
) {
  const visitors = new Map<string, { home: WorldPlace; at: number; waiting: boolean }>();
  const occupied = (home: WorldPlace, id: string) => {
    for (const other of state.keys()) {
      if (other !== id && placeOf(other) === home && roomOf(other) === "bathroom" && !sleeping(other)) return true;
    }
    return false;
  };
  const refusal = (id: string) => {
    const home = placeOf(id);
    if (!home || home.kind !== "home" || !occupied(home, id)) return;
    visitors.set(id, { home, at: seconds(), waiting: false });
    return "The bathroom door is shut. Someone is inside. You can wait for the bathroom.";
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
  return { refusal, settle };
}
