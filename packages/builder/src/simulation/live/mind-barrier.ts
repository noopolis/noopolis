// Holds the sim clock on a tick until every due mind has answered.

export interface MindWake {
  decision_id: string;
  agent: string;
  tick: number;
  reason: string;
}

export interface MindAction {
  type: "set" | "say" | "wait";
  variable?: string;
  value?: number;
  network?: string;
  room?: string;
  text?: string;
}

export interface MindStep {
  actions: unknown[];
  messages: unknown[];
  wakes: MindWake[];
}

export interface MindOrganization {
  step(tick: number, observed?: Readonly<Record<string, number>>): MindStep;
  resolve(decisionId: string, actions: readonly MindAction[], atTick: number): MindStep;
  read?(account: string): { status: string; messages?: readonly { text: string; from: string }[] };
}

export interface MindWorld {
  step(actions: unknown[]): { tick: number };
}

export interface BarrierView {
  holding: boolean;
  tick: number;
  wakes: MindWake[];
  actions: unknown[];
  messages: unknown[];
}

/** One society clock. `step` does not advance while a wake is unanswered. */
export function createMindBarrier(organization: MindOrganization, world: MindWorld) {
  let tick = 0;
  let held: MindStep | null = null;

  const view = (holding: boolean, step: MindStep): BarrierView => ({
    holding, tick, wakes: step.wakes, actions: step.actions, messages: step.messages,
  });

  return {
    get tick() { return tick; },
    step(observed: Readonly<Record<string, number>> = {}): BarrierView {
      if (held) return view(true, held);
      const result = organization.step(tick, observed);
      if (result.wakes.length > 0) {
        held = { actions: [...result.actions], messages: [...result.messages], wakes: [...result.wakes] };
        return view(true, held);
      }
      world.step(result.actions);
      const done = view(false, result);
      tick += 1;
      return done;
    },
    settle(decisionId: string, actions: readonly MindAction[]): BarrierView {
      if (!held) throw Error("No mind is due.");
      const answered = organization.resolve(decisionId, actions, tick);
      held = {
        actions: [...held.actions, ...answered.actions],
        messages: [...held.messages, ...answered.messages],
        wakes: held.wakes.filter((wake) => wake.decision_id !== decisionId),
      };
      if (held.wakes.length > 0) return view(true, held);
      const committed = held;
      held = null;
      world.step(committed.actions);
      const done = view(false, committed);
      tick += 1;
      return done;
    },
  };
}
