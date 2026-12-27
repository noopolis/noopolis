// Stochastic multi-day contagion & paramedic house-call mechanics for live society runs (e.g. Covid 2020 Almagro).
// Opt-in via `society.contagion`: tracks monotonic elapsed minutes across days, seeds pre-lockdown initial/random
// carriers, gates pre-symptomatic shedding to the final hours of incubation, rolls indoor proximity transmission,
// progresses exposed -> mild prodrome -> symptomatic/severe -> treated (home isolation) -> recovered, logs observer
// health events, writes episodic Mneme memories, and dispatches medical responders (SAME 107) via go acts.
import type { ContagionConfig } from "@noopolis/model";
import type { Whereabouts } from "./society-bodies.ts";
import {
  createDispatch, symptomatic,
  type AgentHealth, type ContagionAgent, type ContagionHooks, type HealthStage,
} from "./society-contagion-dispatch.ts";

export type { AgentHealth, ContagionAgent, ContagionHooks, HealthStage };

const MILD_LINES = ["clears a scratchy throat and rubs their eyes", "pauses with a slight dry cough and reaches for water", "checks their forehead, feeling unusually tired"];
const SYMPTOM_LINES = ["coughs dryly into their elbow", "shivers slightly and checks the thermometer", "pauses to catch their breath after a dry cough", "rests a hand on their chest, flushed with fever"];
const SEVERE_LINES = ["has a harsh coughing fit and feels short of breath", "shivers with high fever and leans against the wall", "struggles to catch their breath and calls for medical help"];

const round1 = (value: number): number => Math.round(value * 10) / 10;

export function createContagion(
  config: ContagionConfig,
  agents: readonly ContagionAgent[],
  hooks: ContagionHooks,
  rng: () => number = Math.random,
) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const responders = new Set(config.responders.filter((id) => byId.has(id)));
  const health = new Map<string, AgentHealth>(agents.map((agent) => [agent.id, { stage: "susceptible" }]));
  let seeded = false, lastMinute: number | undefined;

  const of = (id: string): AgentHealth => health.get(id) ?? { stage: "susceptible" };
  const nameOf = (id: string): string => byId.get(id)?.name ?? id;
  const ageOf = (id: string): number => byId.get(id)?.age ?? 35;
  const drawRange = ([lo, hi]: readonly [number, number]): number => lo + rng() * Math.max(0, hi - lo);
  const pick = <T,>(items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))]!;
  const dispatch = createDispatch(config, agents, responders, of, hooks);

  const isolationStart = (id: string, state: AgentHealth): number | undefined =>
    responders.has(id) && symptomatic(state) ? state.symptomAt : state.treatedAt;

  // Count only the part of the observed interval between the start of shedding and recovery.
  const infectiousMinutes = (id: string, start: number, end: number): number => {
    const state = of(id);
    if (state.stage === "susceptible" || state.stage === "recovered" || state.mildAt === undefined) return 0;
    const isolated = isolationStart(id, state);
    const until = isolated === undefined ? end : Math.min(end, isolated + config.recoveryMinutes);
    return Math.max(0, until - Math.max(start, state.mildAt - config.presymptomaticMinutes));
  };

  const infect = (targetId: string, minute: number, incubation: readonly [number, number], from?: string, place?: string): void => {
    const state = health.get(targetId);
    if (!state || state.stage !== "susceptible") return;
    state.stage = "exposed";
    state.exposedAt = minute;
    state.mildAt = minute + drawRange(incubation);
    state.infectedBy = from;
    state.infectedPlace = place;
    hooks.log({
      event: from ? "infected" : "seeded",
      agent: targetId,
      ...(from && { from }),
      ...(place && { place }),
      stage: "exposed",
      pathogen: config.pathogen,
      text: from
        ? nameOf(targetId) + " caught " + config.pathogen + " from " + nameOf(from) + (place ? " at " + hooks.placeName(place) : "")
        : nameOf(targetId) + " started lockdown already carrying " + config.pathogen + " (asymptomatic)",
    });
  };

  const seedInitial = (minute: number): void => {
    seeded = true;
    const earlyWindow: [number, number] = config.initialSymptomMinutes ?? [Math.min(240, config.incubationMinutes[0]), Math.min(540, config.incubationMinutes[1])];
    for (const id of config.initialInfected) if (byId.has(id)) infect(id, minute, earlyWindow);
    const random = config.randomInitial;
    if (!random || random.count <= 0) return;
    const pool = random.pool.filter((id) => byId.has(id) && of(id).stage === "susceptible" && !responders.has(id));
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const randomWindow: [number, number] = config.randomInitialSymptomMinutes ?? [Math.min(900, config.incubationMinutes[0]), Math.min(2160, config.incubationMinutes[1])];
    for (const id of pool.slice(0, random.count)) infect(id, minute, randomWindow);
  };

  const rateFor = (carrier: HealthStage, targetId: string): number => {
    const base = carrier === "exposed" ? config.baseSpreadPerMinute * config.asymptomaticFactor
      : carrier === "mild" ? config.baseSpreadPerMinute * Math.min(0.85, config.asymptomaticFactor * 1.4)
        : carrier === "severe" ? Math.min(1, config.baseSpreadPerMinute * 1.3)
          : carrier === "treated" ? config.baseSpreadPerMinute * config.treatedFactor
            : config.baseSpreadPerMinute;
    // Paramedics wear N95 respirators and gloves on house calls.
    return responders.has(targetId) ? base * 0.15 : base;
  };

  const notifyRoom = (placeId: string | undefined, present: readonly string[], note: string): void => {
    if (!placeId) return;
    for (const id of present) hooks.remember(id, note);
  };

  const dispatchDelay = (severe: boolean, vulnerable: boolean): number => {
    const [lo, hi] = config.dispatchDelayMinutes;
    if (severe || vulnerable) return drawRange([Math.min(lo, 35), Math.min(hi, 90)]);
    return drawRange([lo, hi]);
  };

  return {
    /** Advances stochastic transmission, multi-stage progression, recovery, and paramedic dispatch to elapsed `minute`. */
    step(minute: number, stamp: string, whereOf: (id: string) => Whereabouts): void {
      if (!seeded) seedInitial(minute);
      if (lastMinute !== undefined && minute < lastMinute) {
        lastMinute = minute;
        return;
      }
      const start = lastMinute ?? minute;
      lastMinute = minute;

      // Group indoor residents by place (sleeping household members still share indoor air, at a reduced rate).
      const presentByPlace = new Map<string, string[]>();
      for (const agent of agents) {
        const where = whereOf(agent.id);
        if (where.moving || !where.place) continue;
        presentByPlace.set(where.place, [...presentByPlace.get(where.place) ?? [], agent.id]);
      }

      // 1. Stochastic proximity transmission in shared indoor rooms.
      if (minute > start) {
        for (const [placeId, present] of presentByPlace) {
          if (present.length < 2) continue;
          const carriers = present.map((id) => ({ id, dt: infectiousMinutes(id, start, minute) })).filter(({ dt }) => dt > 0);
          if (!carriers.length) continue;
          for (const targetId of present) {
            if (of(targetId).stage !== "susceptible") continue;
            for (const { id: carrierId, dt } of carriers) {
              const carrier = of(carrierId);
              const asleep = whereOf(carrierId).sleeping || whereOf(targetId).sleeping;
              const stage = isolationStart(carrierId, carrier) === undefined ? carrier.stage : "treated";
              const r = rateFor(stage, targetId) * (asleep ? 0.35 : 1);
              const prob = 1 - Math.pow(1 - Math.min(1, Math.max(0, r)), dt);
              if (rng() < prob) {
                infect(targetId, minute, config.incubationMinutes, carrierId, placeId);
                break;
              }
            }
          }
        }
      }

      // 2. Exposed -> mild prodrome -> symptomatic/severe -> periodic symptoms -> multi-day recovery.
      for (const agent of agents) {
        const h = of(agent.id);
        const where = whereOf(agent.id);
        const placeId = where.place;
        const room = placeId ? presentByPlace.get(placeId) ?? [agent.id] : [agent.id];

        if (h.stage === "exposed" && h.mildAt !== undefined && minute >= h.mildAt) {
          // One in five infections resolves without noticeable symptoms or a conscious memory.
          if (rng() >= 0.8) {
            h.stage = "recovered";
            h.recoveredAt = minute;
            hooks.log({ event: "recovered", agent: agent.id, stage: h.stage, pathogen: config.pathogen,
              text: agent.name + " recovered from " + config.pathogen + " without developing symptoms." });
            continue;
          }
          h.stage = "mild";
          h.feverC = round1(37.4 + rng() * 0.4);
          h.symptomAt = h.mildAt + drawRange(config.prodromeMinutes);
          h.lastSymptomAt = minute;
          const desc = agent.name + " notices a scratchy throat, fatigue, and low-grade temperature (" + h.feverC.toFixed(1) + "°C)";
          hooks.log({ event: "prodrome", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, pathogen: config.pathogen, text: desc });
          if (!where.sleeping) hooks.act(agent.id, "clears a scratchy throat and looks fatigued", "early symptoms");
          hooks.remember(agent.id, "At " + stamp + ", you started feeling a scratchy throat and mild fatigue (" + h.feverC.toFixed(1) + "°C).");
          if (agent.body === "llm") hooks.wake?.(agent.id, "early symptoms");
        }

        if (h.stage === "mild" && h.symptomAt !== undefined && minute >= h.symptomAt) {
          const vulnerable = ageOf(agent.id) >= config.vulnerableAge;
          const severeProb = vulnerable ? Math.min(0.85, config.severeChance * 2.2) : config.severeChance;
          const severe = rng() < severeProb;
          h.stage = severe ? "severe" : "symptomatic";
          h.feverC = round1(severe ? 38.6 + rng() * 0.8 : 38.0 + rng() * 0.5);
          if (!responders.has(agent.id) && agent.body !== "llm") h.dispatchAfter = h.symptomAt + dispatchDelay(severe, vulnerable);
          h.lastSymptomAt = minute;
          const desc = severe
            ? agent.name + " develops a high fever (" + h.feverC.toFixed(1) + "°C), heavy cough, and shortness of breath"
            : agent.name + " develops a persistent dry cough and fever (" + h.feverC.toFixed(1) + "°C)";
          hooks.log({ event: "symptoms", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, pathogen: config.pathogen, text: desc });
          if (!where.sleeping) hooks.act(agent.id, severe ? "breaks into a harsh cough with high fever (" + h.feverC.toFixed(1) + "°C)" : "coughs dryly with a " + h.feverC.toFixed(1) + "°C fever", "symptoms");
          notifyRoom(placeId, room, "At " + stamp + (placeId ? " at " + hooks.placeName(placeId) : "") + ", " + desc + ".");
          if (agent.body === "llm") hooks.wake?.(agent.id, severe ? "severe symptoms" : "symptoms");
        }

        if (h.stage === "mild" && !where.sleeping && minute - (h.lastSymptomAt ?? 0) >= 75) {
          h.lastSymptomAt = minute;
          const cue = pick(MILD_LINES);
          hooks.log({ event: "cough", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, text: agent.name + " " + cue });
          hooks.act(agent.id, cue, "early symptoms");
          continue;
        }

        const isolated = isolationStart(agent.id, h);
        if (isolated !== undefined && minute - isolated >= config.recoveryMinutes) {
          h.stage = "recovered";
          h.recoveredAt = minute;
          h.feverC = undefined;
          const note = agent.name + " recovered from " + config.pathogen + " after home isolation.";
          hooks.log({ event: "recovered", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, pathogen: config.pathogen, text: note });
          notifyRoom(placeId, room, "At " + stamp + ", " + note);
          continue;
        }

        if (symptomatic(h) && !where.sleeping && minute - (h.lastSymptomAt ?? 0) >= 45) {
          h.lastSymptomAt = minute;
          if (h.stage === "symptomatic" && rng() < (ageOf(agent.id) >= config.vulnerableAge ? 0.2 : 0.08)) {
            h.stage = "severe";
            h.feverC = round1(Math.max(h.feverC ?? 38.6, 38.7 + rng() * 0.6));
            if (h.dispatchAfter !== undefined) h.dispatchAfter = Math.min(h.dispatchAfter, minute + 45);
          }
          const cue = pick(h.stage === "severe" ? SEVERE_LINES : SYMPTOM_LINES);
          hooks.log({ event: "cough", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, text: agent.name + " " + cue });
          hooks.act(agent.id, cue, "symptoms");
          continue;
        }
      }

      // 3. Paramedic 107 dispatch & house calls.
      dispatch.step(minute, stamp, whereOf, presentByPlace);
    },

    /** Whether this resident should remain in home isolation rather than walking out on errands. */
    mustIsolate(agentId: string): boolean {
      const h = of(agentId);
      return symptomatic(h) || h.stage === "treated";
    },

    /** Mind-driven 107 call: invoked when an LLM agent phones a responder about themselves or a sick household member. */
    recordCall107(callerId: string, responderId: string, minute: number, stamp: string, whereOf: (id: string) => Whereabouts): boolean {
      if (!responders.has(responderId)) return false;
      const callerPlace = whereOf(callerId).place;
      const candidates = [callerId, ...agents.filter((a) => a.id !== callerId && callerPlace && whereOf(a.id).place === callerPlace).map((a) => a.id)];
      const patientId = candidates.find((id) => { const s = of(id).stage; return s === "severe" || s === "symptomatic" || s === "mild"; });
      if (!patientId) return false;
      const h = of(patientId);
      if (h.calledAt === undefined) {
        h.calledAt = minute;
        const place = whereOf(patientId).place;
        const text = nameOf(callerId) + " called SAME 107 (" + nameOf(responderId) + ") about " + nameOf(patientId) + "'s respiratory symptoms.";
        hooks.log({ event: "call_107", agent: patientId, caller: callerId, to: responderId, ...(place && { place }), stage: h.stage, pathogen: config.pathogen, text });
        hooks.remember(patientId, "At " + stamp + ", " + text);
        if (callerId !== patientId) hooks.remember(callerId, "At " + stamp + ", " + text);
      }
      hooks.wake?.(responderId, "107 call for " + nameOf(patientId));
      return true;
    },

    /** Mind-driven triage: invoked when an LLM responder hands masks/medicine or treats a co-present ill resident. */
    treatPatient(responderId: string, patientId: string, minute: number, stamp: string, whereOf: (id: string) => Whereabouts): boolean {
      if (!responders.has(responderId)) return false;
      const rWhere = whereOf(responderId), pWhere = whereOf(patientId);
      if (rWhere.moving || pWhere.moving || !rWhere.place || rWhere.place !== pWhere.place) return false;
      const h = of(patientId);
      if (h.stage !== "mild" && h.stage !== "symptomatic" && h.stage !== "severe") return false;
      h.stage = "treated";
      h.treatedAt = minute;
      h.treatedBy = responderId;
      const fever = h.feverC ? h.feverC.toFixed(1) + "°C" : "elevated temperature";
      const note = "At " + stamp + " in " + hooks.placeName(rWhere.place) + ", paramedic " + nameOf(responderId)
        + " examined " + nameOf(patientId) + " (fever " + fever + "), handed out surgical masks and paracetamol, and ordered strict home isolation.";
      hooks.log({ event: "triage", agent: responderId, to: patientId, place: rWhere.place, pathogen: config.pathogen, text: note });
      const room = agents.filter((a) => !whereOf(a.id).moving && whereOf(a.id).place === rWhere.place).map((a) => a.id);
      notifyRoom(rWhere.place, room, note);
      return true;
    },

    /** Observable illness only. A carrier who never felt ill has no clinical history to recall. */
    clinicalStage(agentId: string): HealthStage | undefined {
      const h = of(agentId);
      return h.symptomAt === undefined ? undefined : h.stage;
    },

    /** Bodily & clinical health awareness injected into an agent's Jungian council (never leaks invisible exposure). */
    describe(agentId: string, whereOf: (id: string) => Whereabouts): string {
      const h = of(agentId);
      const parts: string[] = [];
      if (h.stage === "mild") {
        parts.push("Your throat feels scratchy and you feel tired with a " + (h.feverC ?? 37.6).toFixed(1) + "°C temperature; you hope it is just fatigue or dust, not " + config.pathogen + ".");
      } else if (symptomatic(h)) {
        const severe = h.stage === "severe";
        parts.push(severe ? "You have a high fever (" + (h.feverC ?? 38.9).toFixed(1) + "°C), heavy coughing, and chest tightness."
          : "You have a persistent dry cough, aches, and a " + (h.feverC ?? 38.2).toFixed(1) + "°C fever.");
        if (h.calledAt !== undefined) parts.push("Your household has called SAME 107.");
        else if (severe) parts.push(byId.get(agentId)?.body === "llm" ? "You urgently need SAME 107 medical help — phone @elena if you want a paramedic house call." : "You urgently need SAME 107 medical help.");
        else if (!responders.has(agentId)) parts.push(byId.get(agentId)?.body === "llm" ? "You should stay home and decide whether to phone @elena (SAME 107)." : "You should stay home and think about calling SAME 107.");
      } else if (h.stage === "treated") {
        parts.push("Paramedic " + nameOf(h.treatedBy ?? "") + " examined you, gave you surgical masks and paracetamol, and ordered strict home isolation.");
      } else if (h.stage === "recovered" && h.symptomAt !== undefined) {
        parts.push("You recently recovered from " + config.pathogen + " after home isolation.");
      }
      const me = whereOf(agentId);
      if (me.place && !me.moving) {
        const sickHere = agents.filter((other) => {
          const at = whereOf(other.id);
          return other.id !== agentId && !at.moving && at.place === me.place && symptomatic(of(other.id));
        });
        if (sickHere.length) parts.push(sickHere.map((s) => s.name).join(" and ") + " here " + (sickHere.length === 1 ? "is" : "are") + " visibly coughing and feverish.");
      }
      if (responders.has(agentId)) parts.push(dispatch.describe(agentId, whereOf));
      return parts.join(" ");
    },

    /** Priority bonus for rooms with active symptoms or a paramedic house call. */
    urgency(placeId: string, whereOf: (id: string) => Whereabouts): number {
      if (dispatch.visiting(placeId, whereOf)) return 3;
      let priority = 0;
      for (const agent of agents) {
        const at = whereOf(agent.id);
        if (at.moving || at.place !== placeId) continue;
        const stage = of(agent.id).stage;
        if (stage === "severe") return 3;
        if (stage === "symptomatic") priority = 2;
      }
      return priority;
    },

    /** Current stage snapshot for tests and diagnostics. */
    snapshot: (): Record<string, AgentHealth> => Object.fromEntries([...health].map(([id, state]) => [id, { ...state }])),
  };
}
