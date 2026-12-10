// Moves asked of the running world from outside the organization (a mind run), as Simfile body acts: `affordance:go`
// to walk to a place, `affordance:board` to board a chosen line at the stop serving where the agent stands, and
// `affordance:leave` to get off at the stop its vehicle stands at.
export type BodyAct =
  | { actor: string; act_id: string; action?: "go"; to: string }
  | { actor: string; act_id: string; action: "board"; line: string }
  | { actor: string; act_id: string; action: "leave" };

/** Whether a message from a mind run is a body act. */
export function isBodyAct(value: unknown): value is BodyAct {
  if (!value || typeof value !== "object") return false;
  const act = value as Record<string, unknown>;
  if (typeof act.actor !== "string" || typeof act.act_id !== "string") return false;
  if (act.action === "board") return typeof act.line === "string";
  if (act.action === "leave") return true;
  return (act.action === undefined || act.action === "go") && typeof act.to === "string";
}

const simfileAct = (act: BodyAct): { action: string; input: object } =>
  act.action === "board" ? { action: "affordance:board", input: { line: act.line } }
    : act.action === "leave" ? { action: "affordance:leave", input: {} }
      : { action: "affordance:go", input: { to: act.to } };

/** Riders whose vehicle stands at a stop other than the one they boarded at, as the frame shows them. */
export function stoppedRiders(frame: {
  agents: readonly { id: string; vehicleId?: string | undefined; board?: string | undefined }[];
  vehicles?: readonly { id: string; stop?: string | undefined }[] | undefined;
}): Set<string> {
  const stops = new Map((frame.vehicles ?? []).filter((car) => car.stop).map((car) => [car.id, car.stop]));
  return new Set(frame.agents.filter((agent) => agent.vehicleId && stops.has(agent.vehicleId) && stops.get(agent.vehicleId) !== agent.board)
    .map((agent) => agent.id));
}

/**
 * Requests wait here and join the next step's acts, addressed to the tick about to be stepped. Simfile holds a
 * vehicle's doors only for the tick right after a frame showed it standing, and a mind answers later than that, so a
 * leave waits here until the rider's vehicle stands at a stop and goes out on that very next tick.
 */
export function createActQueue(): { add(acts: readonly BodyAct[]): void; drain(tick: number, stopped: ReadonlySet<string>): unknown[] } {
  let pending: BodyAct[] = [];
  return {
    add(acts) { pending.push(...acts); },
    drain(tick, stopped) {
      const due = pending.filter((act) => act.action !== "leave" || stopped.has(act.actor));
      pending = pending.filter((act) => !due.includes(act));
      return due.map((act) => ({ at_tick: tick, act_id: act.act_id, ...simfileAct(act), actor: act.actor, principal_id: "agent:" + act.actor }));
    },
  };
}
