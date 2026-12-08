// A society's clock beside its minds. The sim clock never waits for a mind unless the run asks it to:
// a mind is a slow talker, and its answer lands on the tick it arrives, with the tick it was asked on.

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
  step(actions: unknown[]): unknown;
}

/** One answered mind: the sim tick it was asked on and the sim tick its actions were applied on. */
export interface MindDecision {
  decision_id: string;
  agent: string;
  asked: number;
  applied: number;
}

export interface MindClockView {
  /** True only when the run waits for minds and one is still open. */
  holding: boolean;
  tick: number;
  /** Minds asked and not answered yet. */
  open: MindWake[];
  actions: unknown[];
  messages: unknown[];
  decisions: MindDecision[];
}

/**
 * The organization decides in order: it leaves a decision tick only once that tick's minds have answered.
 * The world's own tick does not wait for that unless `wait` is set; then the clock holds until every open mind answers.
 */
export function createMindClock(organization: MindOrganization, world: MindWorld, options: { wait?: boolean } = {}) {
  const wait = options.wait === true;
  let tick = 0;
  let decisionTick = 0;
  let open: { wake: MindWake; asked: number }[] = [];
  let due: { actions: unknown[]; messages: unknown[]; decisions: MindDecision[] } = { actions: [], messages: [], decisions: [] };
  const decisions: MindDecision[] = [];

  const view = (holding: boolean): MindClockView => ({ holding, tick, open: open.map((row) => row.wake), ...due });
  const advance = (): MindClockView => {
    world.step(due.actions);
    const done = view(false);
    due = { actions: [], messages: [], decisions: [] };
    tick += 1;
    return done;
  };

  return {
    get tick() { return tick; },
    decisions: (): MindDecision[] => decisions.slice(),
    step(observed: Readonly<Record<string, number>> = {}): MindClockView {
      if (open.length === 0) {
        const result = organization.step(decisionTick, observed);
        due.actions.push(...result.actions);
        due.messages.push(...result.messages);
        open = result.wakes.map((wake) => ({ wake, asked: tick }));
        if (open.length === 0) decisionTick += 1;
      }
      return wait && open.length > 0 ? view(true) : advance();
    },
    settle(decisionId: string, actions: readonly MindAction[]): MindClockView {
      const row = open.find((candidate) => candidate.wake.decision_id === decisionId);
      if (!row) throw Error("No mind is open for " + decisionId + ".");
      const answered = organization.resolve(decisionId, actions, decisionTick);
      open = open.filter((candidate) => candidate !== row);
      const decision: MindDecision = { decision_id: decisionId, agent: row.wake.agent, asked: row.asked, applied: tick };
      decisions.push(decision);
      due.actions.push(...answered.actions);
      due.messages.push(...answered.messages);
      due.decisions.push(decision);
      if (open.length > 0) return view(wait);
      decisionTick += 1;
      return wait ? advance() : view(false);
    },
  };
}
