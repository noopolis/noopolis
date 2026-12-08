// Moves asked of the running world from outside the organization (a mind run), as Simfile `affordance:go` acts.
export interface GoRequest { actor: string; to: string; act_id: string }

/** Requests wait here and join the next step's acts, addressed to the tick about to be stepped. */
export function createActQueue(): { add(acts: readonly GoRequest[]): void; drain(tick: number): unknown[] } {
  const pending: GoRequest[] = [];
  return {
    add(acts) { pending.push(...acts); },
    drain: (tick) => pending.splice(0).map((act) => ({
      at_tick: tick, act_id: act.act_id, action: "affordance:go", input: { to: act.to }, actor: act.actor, principal_id: "agent:" + act.actor,
    })),
  };
}
