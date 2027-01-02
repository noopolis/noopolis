import { personalExp } from "./personal-decay.ts";
import { hash, type AgentMindSpec, type Whereabouts } from "./society-bodies.ts";

import { priorDay, type PriorDay } from "./personal-history.ts";

export interface BodyBudget {
  history?:PriorDay;
  hunger: number;
  /** Hydration deficit, so a larger value means thirstier. */
  hydration: number;
  fatigue: number;
  stress: number;
  valence: number;
  arousal: number;
  lastMealMin: number;
}

interface Options {
  agents: readonly (AgentMindSpec | Pick<AgentMindSpec, "id">)[];
  seed: string;
  log?: (kind: string, fields: Record<string, unknown>) => void;
}

const clamp = (value: number, min = 0) => Math.max(min, Math.min(1, value));

function cues(body: BodyBudget): string[] {
  const felt: string[] = [];
  if (body.hunger >= 0.62) felt.push("hungry");
  if (body.hydration >= 0.68) felt.push("thirsty");
  if (body.fatigue >= 0.72) felt.push("exhausted");
  if (body.stress >= 0.58) felt.push("tense");
  if (!felt.length && body.valence <= -0.35) felt.push("uneasy");
  return felt;
}

export function createInteroceptionSystem({ agents, seed, log }: Options) {
  const bodies = new Map<string, BodyBudget>();
  // Keep transient affect separate so recalculating the budget doesn't erase social cues.
  const affect = new Map<string, number>();
  let clock: number | undefined;
  for (const { id } of agents) {
    const draw = (key: string) => (hash(seed + "/" + id + "/" + key) % 100) / 1000;
    bodies.set(id, {
      hunger: 0.14 + draw("food"), hydration: 0.1 + draw("water"), fatigue: 0.1 + draw("rest"),
      stress: 0.1, arousal: 0.35, valence: 0.15, lastMealMin: 0,
    });
  }

  function update(id: string, change: (body: BodyBudget) => void) {
    const body = bodies.get(id);
    if (!body) return;
    const previous = log && cues(body).join(", ");
    change(body);
    const load = [body.hunger, body.hydration, body.fatigue, body.stress]
      .reduce((sum, value) => sum + Math.max(0, value - 0.3) ** 2, 0);
    body.valence = clamp(0.15 + (affect.get(id) ?? 0) - 1.25 * load, -1);
    if (log && previous !== cues(body).join(", ")) log("body-budget", { id, ...body });
  }

  function step(totalMin: number, whereOf: (id: string) => Whereabouts, sleepingOf: (id: string) => boolean, personal=false, exact=false) {
    const relax = (value: number, baseline: number, elapsed: number, tau: number) =>
      baseline + (value - baseline) * personalExp(-elapsed / tau, exact);
    if (clock===undefined && personal) for (const spec of agents) {
      if ("home" in spec) update(spec.id,b=>Object.assign(b,priorDay(spec,seed,totalMin,sleepingOf(spec.id))));
    }
    // Runs can start at any wall-clock hour. The first sample anchors elapsed time.
    const dt = totalMin - (clock ?? totalMin);
    clock ??= totalMin;
    if (dt <= 0) return;
    clock = totalMin;
    for (const id of bodies.keys()) {
      const asleep = sleepingOf(id);
      const effort = !asleep && whereOf(id).moving ? 1.12 : 1;
      update(id, (body) => {
        body.hunger = clamp(body.hunger + dt * (body.history?.hungerRate ?? 1) * (asleep ? 0.0007 : 0.0022 * effort));
        body.hydration = clamp(body.hydration + dt * (body.history?.thirstRate ?? 1) * (asleep ? 0.0009 : 0.0028 * effort));
        body.fatigue = clamp(body.fatigue + dt * (body.history?.fatigueRate ?? 1) * (asleep ? -0.002 : 0.0011 * effort));
        body.stress = relax(body.stress, 0.1, dt, asleep ? 45 : 110);
        body.arousal = relax(body.arousal, asleep ? 0.08 : 0.35, dt, 40);
        affect.set(id, relax(affect.get(id) ?? 0, 0, dt, 80));
      });
    }
  }

  function noteSocialTone(id: string, deltaValence: number, deltaStress: number) {
    update(id, (body) => {
      affect.set(id, clamp((affect.get(id) ?? 0) + deltaValence, -1));
      body.stress = clamp(body.stress + deltaStress);
    });
  }

  return {
    step, noteSocialTone,
    snapshot(id: string) {
      const body = bodies.get(id);
      return body && {body:{...body},mood:affect.get(id) ?? 0,minute:clock};
    },
    restore(id:string, state:{body:BodyBudget; mood:number; minute?:number|undefined}) {
      if (!bodies.has(id)) return;
      bodies.set(id,{...state.body});
      affect.set(id,state.mood);
      clock=state.minute;
    },
    stateOf(id: string) {
      const body = bodies.get(id);
      return body && { ...body };
    },
    noteEat(id: string, amount = 0.75) {
      if (amount <= 0) return;
      update(id, (body) => {
        body.hunger = clamp(body.hunger - amount);
        body.lastMealMin = clock ?? 0;
      });
    },
    noteDrink(id: string, caffeine: boolean | number = false) {
      update(id, (body) => {
        body.hydration = clamp(body.hydration - 0.7);
        body.arousal = clamp(body.arousal + 0.25 * clamp(Number(caffeine)));
      });
    },
    noteSurprise(id: string, magnitude: number) {
      update(id, (body) => {
        body.arousal = clamp(body.arousal + 0.55 * clamp(magnitude));
        body.stress = clamp(body.stress + 0.28 * clamp(magnitude));
      });
    },
    noteDreamMood(id: string, mood: string, intensity: number) {
      const direction = /fear|anxi|dread|sad|nightmare|angry|dark/i.test(mood) ? -1
        : /calm|joy|happy|peace|warm|relief|hope/i.test(mood) ? 1 : 0;
      const shift = direction * clamp(intensity);
      noteSocialTone(id, shift * 0.35, -shift * 0.2);
    },
    describe(id: string) {
      const body = bodies.get(id);
      const felt = body ? cues(body) : [];
      return felt.length ? "I feel " + felt.join(", ") + "." : "";
    },
  };
}
