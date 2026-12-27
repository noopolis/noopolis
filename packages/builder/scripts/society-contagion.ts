// Stochastic multi-day contagion & paramedic house-call mechanics for live society runs (e.g. Covid 2020 Almagro).
// Opt-in via `society.contagion`: tracks monotonic elapsed minutes across days, seeds pre-lockdown initial/random
// carriers, gates pre-symptomatic shedding to the final hours of incubation, rolls indoor proximity transmission,
// progresses exposed -> mild prodrome -> symptomatic/severe -> treated (home isolation) -> recovered, logs observer
// health events, writes episodic Mneme memories, and dispatches medical responders (SAME 107) via go acts.
import type { ContagionConfig } from "@noopolis/model";
import type { BodyGo, Whereabouts } from "./society-bodies.ts";

export type HealthStage = "susceptible" | "exposed" | "mild" | "symptomatic" | "severe" | "treated" | "recovered";

export interface AgentHealth {
  stage: HealthStage;
  exposedAt?: number | undefined;
  mildAt?: number | undefined;
  symptomAt?: number | undefined;
  dispatchAfter?: number | undefined;
  infectedBy?: string | undefined;
  infectedPlace?: string | undefined;
  lastSymptomAt?: number | undefined;
  treatedAt?: number | undefined;
  treatedBy?: string | undefined;
  recoveredAt?: number | undefined;
  feverC?: number | undefined;
}

export interface ContagionAgent {
  id: string;
  name: string;
  home: string;
  age?: number | undefined;
}

export interface ContagionHooks {
  log: (fields: Record<string, unknown>) => void;
  act: (agentId: string, text: string, reason: string, go?: BodyGo) => void;
  remember: (agentId: string, text: string) => void;
  placeName: (placeId: string) => string;
}

interface ResponderState {
  status: "idle" | "en_route" | "treating" | "returning";
  patientId?: string | undefined;
  targetPlace?: string | undefined;
  arrivedAt?: number | undefined;
  dispatchedAt?: number | undefined;
}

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
  const dispatch = new Map<string, ResponderState>([...responders].map((id) => [id, { status: "idle" }]));
  let seeded = false, lastMinute: number | undefined, goSeq = 0;

  const of = (id: string): AgentHealth => health.get(id) ?? { stage: "susceptible" };
  const nameOf = (id: string): string => byId.get(id)?.name ?? id;
  const ageOf = (id: string): number => byId.get(id)?.age ?? 35;
  const drawRange = ([lo, hi]: readonly [number, number]): number => lo + rng() * Math.max(0, hi - lo);
  const pick = <T,>(items: readonly T[]): T => items[Math.min(items.length - 1, Math.floor(rng() * items.length))]!;
  const actId = (agentId: string, minute: number): string => "health-" + agentId + "-" + Math.round(minute) + "-" + (goSeq += 1);

  const isInfectious = (state: AgentHealth, minute: number): boolean => {
    if (state.stage === "susceptible" || state.stage === "recovered") return false;
    if (state.stage === "exposed") {
      // Newly infected residents do not shed until the final pre-symptomatic window of incubation.
      return state.mildAt !== undefined && minute >= state.mildAt - config.presymptomaticMinutes;
    }
    return true;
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

  const stepResponders = (minute: number, stamp: string, whereOf: (id: string) => Whereabouts, presentByPlace: ReadonlyMap<string, readonly string[]>): void => {
    const claimed = new Set([...dispatch.values()].map((entry) => entry.patientId).filter(Boolean));
    for (const [responderId, state] of dispatch) {
      const where = whereOf(responderId);
      const base = config.dispatchBase ?? byId.get(responderId)?.home;

      if (state.status === "en_route" && state.patientId) {
        const patientPlace = whereOf(state.patientId).place ?? state.targetPlace;
        if (patientPlace && patientPlace !== state.targetPlace && !where.moving) {
          state.targetPlace = patientPlace;
          hooks.act(responderId, "redirects to " + hooks.placeName(patientPlace) + " for " + nameOf(state.patientId), "107 dispatch", { to: patientPlace, act_id: actId(responderId, minute) });
          continue;
        }
        if (where.place && where.place === state.targetPlace && !where.moving) {
          state.status = "treating";
          state.arrivedAt = minute;
          const patient = of(state.patientId);
          const fever = patient.feverC ? patient.feverC.toFixed(1) + "°C" : "elevated temperature";
          const note = "At " + stamp + " in " + hooks.placeName(where.place) + ", paramedic " + nameOf(responderId)
            + " examined " + nameOf(state.patientId) + " (fever " + fever + "), handed out surgical masks and paracetamol, and ordered strict home isolation.";
          patient.stage = "treated";
          patient.treatedAt = minute;
          patient.treatedBy = responderId;
          hooks.log({ event: "triage", agent: responderId, to: state.patientId, place: where.place, pathogen: config.pathogen, text: note });
          hooks.act(responderId, "examines " + nameOf(state.patientId) + " and hands out surgical masks and isolation guidance", "SAME 107 triage");
          notifyRoom(where.place, presentByPlace.get(where.place) ?? [responderId, state.patientId], note);
        }
        continue;
      }

      if (state.status === "treating") {
        if (state.arrivedAt !== undefined && minute - state.arrivedAt >= config.visitMinutes) {
          state.patientId = undefined;
          state.targetPlace = undefined;
          state.arrivedAt = undefined;
          state.status = base && where.place !== base ? "returning" : "idle";
          if (state.status === "returning" && base) {
            hooks.act(responderId, "walks back to " + hooks.placeName(base), "SAME 107 standby", { to: base, act_id: actId(responderId, minute) });
          }
        }
        continue;
      }

      if (state.status === "returning") {
        if (!base || (where.place === base && !where.moving)) state.status = "idle";
        continue;
      }

      // Idle: pick highest-priority untreated resident whose household has called SAME 107 (severe > elderly > earliest).
      const waiting = agents
        .filter((agent) => {
          if (responders.has(agent.id) || claimed.has(agent.id)) return false;
          const h = of(agent.id);
          if (h.stage !== "symptomatic" && h.stage !== "severe") return false;
          return h.dispatchAfter !== undefined && minute >= h.dispatchAfter && !!whereOf(agent.id).place;
        })
        .sort((a, b) => {
          const ha = of(a.id), hb = of(b.id);
          const sa = (ha.stage === "severe" ? 2 : 0) + (ageOf(a.id) >= config.vulnerableAge ? 1 : 0);
          const sb = (hb.stage === "severe" ? 2 : 0) + (ageOf(b.id) >= config.vulnerableAge ? 1 : 0);
          if (sa !== sb) return sb - sa;
          return (ha.dispatchAfter ?? 0) - (hb.dispatchAfter ?? 0);
        });
      const next = waiting[0];
      if (!next) continue;
      const targetPlace = whereOf(next.id).place;
      if (!targetPlace) continue;
      claimed.add(next.id);
      state.status = "en_route";
      state.patientId = next.id;
      state.targetPlace = targetPlace;
      state.dispatchedAt = minute;
      const text = nameOf(responderId) + " dispatches from SAME 107 to " + hooks.placeName(targetPlace) + " to check on " + next.name;
      hooks.log({ event: "dispatch", agent: responderId, to: next.id, place: targetPlace, pathogen: config.pathogen, text });
      hooks.remember(responderId, "At " + stamp + ", 107 dispatch sent you to " + hooks.placeName(targetPlace) + " to examine " + next.name + " for persistent respiratory symptoms.");
      if (where.place === targetPlace) {
        state.arrivedAt = undefined;
      } else {
        hooks.act(responderId, "responds to 107 call at " + hooks.placeName(targetPlace) + " for " + next.name, "SAME 107 dispatch", { to: targetPlace, act_id: actId(responderId, minute) });
      }
    }
  };

  return {
    /** Advances stochastic transmission, multi-stage progression, recovery, and paramedic dispatch to elapsed `minute`. */
    step(minute: number, stamp: string, whereOf: (id: string) => Whereabouts): void {
      if (!seeded) seedInitial(minute);
      if (lastMinute !== undefined && minute < lastMinute) {
        lastMinute = minute;
        return;
      }
      const dt = lastMinute === undefined ? 0 : Math.min(30, Math.max(0, minute - lastMinute));
      lastMinute = minute;

      // Group indoor residents by place (sleeping household members still share indoor air, at reduced rate via dt).
      const presentByPlace = new Map<string, string[]>();
      for (const agent of agents) {
        const where = whereOf(agent.id);
        if (where.moving || !where.place) continue;
        presentByPlace.set(where.place, [...presentByPlace.get(where.place) ?? [], agent.id]);
      }

      // 1. Stochastic proximity transmission in shared indoor rooms.
      if (dt > 0) {
        for (const [placeId, present] of presentByPlace) {
          if (present.length < 2) continue;
          const carriers = present.filter((id) => isInfectious(of(id), minute));
          if (!carriers.length) continue;
          for (const targetId of present) {
            if (of(targetId).stage !== "susceptible") continue;
            for (const carrierId of carriers) {
              if (carrierId === targetId) continue;
              const r = rateFor(of(carrierId).stage, targetId);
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
          h.stage = "mild";
          h.feverC = round1(37.4 + rng() * 0.4);
          h.symptomAt = minute + drawRange(config.prodromeMinutes);
          h.lastSymptomAt = minute;
          const desc = agent.name + " notices a scratchy throat, fatigue, and low-grade temperature (" + h.feverC.toFixed(1) + "°C)";
          hooks.log({ event: "prodrome", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, pathogen: config.pathogen, text: desc });
          if (!where.sleeping) hooks.act(agent.id, "clears a scratchy throat and looks fatigued", "early symptoms");
          hooks.remember(agent.id, "At " + stamp + ", you started feeling a scratchy throat and mild fatigue (" + h.feverC.toFixed(1) + "°C).");
          continue;
        }

        if (h.stage === "mild" && h.symptomAt !== undefined && minute >= h.symptomAt) {
          const vulnerable = ageOf(agent.id) >= config.vulnerableAge;
          const severeProb = vulnerable ? Math.min(0.85, config.severeChance * 2.2) : config.severeChance;
          const severe = rng() < severeProb;
          h.stage = severe ? "severe" : "symptomatic";
          h.feverC = round1(severe ? 38.6 + rng() * 0.8 : 38.0 + rng() * 0.5);
          h.dispatchAfter = minute + dispatchDelay(severe, vulnerable);
          h.lastSymptomAt = minute;
          const desc = severe
            ? agent.name + " develops a high fever (" + h.feverC.toFixed(1) + "°C), heavy cough, and shortness of breath"
            : agent.name + " develops a persistent dry cough and fever (" + h.feverC.toFixed(1) + "°C)";
          hooks.log({ event: "symptoms", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, pathogen: config.pathogen, text: desc });
          if (!where.sleeping) hooks.act(agent.id, severe ? "breaks into a harsh cough with high fever (" + h.feverC.toFixed(1) + "°C)" : "coughs dryly with a " + h.feverC.toFixed(1) + "°C fever", "symptoms");
          notifyRoom(placeId, room, "At " + stamp + (placeId ? " at " + hooks.placeName(placeId) : "") + ", " + desc + ".");
          continue;
        }

        if (h.stage === "mild" && !where.sleeping && minute - (h.lastSymptomAt ?? 0) >= 75) {
          h.lastSymptomAt = minute;
          const cue = pick(MILD_LINES);
          hooks.log({ event: "cough", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, text: agent.name + " " + cue });
          hooks.act(agent.id, cue, "early symptoms");
          continue;
        }

        if ((h.stage === "symptomatic" || h.stage === "severe") && !where.sleeping && minute - (h.lastSymptomAt ?? 0) >= 45) {
          h.lastSymptomAt = minute;
          if (h.stage === "symptomatic" && rng() < (ageOf(agent.id) >= config.vulnerableAge ? 0.2 : 0.08)) {
            h.stage = "severe";
            h.feverC = round1(Math.max(h.feverC ?? 38.6, 38.7 + rng() * 0.6));
            h.dispatchAfter = Math.min(h.dispatchAfter ?? minute + 45, minute + 45);
          }
          const cue = pick(h.stage === "severe" ? SEVERE_LINES : SYMPTOM_LINES);
          hooks.log({ event: "cough", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, feverC: h.feverC, text: agent.name + " " + cue });
          hooks.act(agent.id, cue, "symptoms");
          continue;
        }

        if (h.stage === "treated" && h.treatedAt !== undefined && minute - h.treatedAt >= config.recoveryMinutes) {
          h.stage = "recovered";
          h.recoveredAt = minute;
          h.feverC = undefined;
          const note = agent.name + " recovered from " + config.pathogen + " after home isolation.";
          hooks.log({ event: "recovered", agent: agent.id, ...(placeId && { place: placeId }), stage: h.stage, pathogen: config.pathogen, text: note });
          notifyRoom(placeId, room, "At " + stamp + ", " + note);
        }
      }

      // 3. Paramedic 107 dispatch & house calls.
      stepResponders(minute, stamp, whereOf, presentByPlace);
    },

    /** Whether this resident should remain in home isolation rather than walking out on errands. */
    mustIsolate(agentId: string): boolean {
      if (responders.has(agentId)) return false;
      const stage = of(agentId).stage;
      return stage === "symptomatic" || stage === "severe" || stage === "treated";
    },

    /** Bodily & clinical health awareness injected into an agent's Jungian council (never leaks invisible exposure). */
    describe(agentId: string, whereOf: (id: string) => Whereabouts): string {
      const h = of(agentId);
      const parts: string[] = [];
      if (h.stage === "mild") {
        parts.push("Your throat feels scratchy and you feel tired with a " + (h.feverC ?? 37.6).toFixed(1) + "°C temperature; you hope it is just fatigue or dust, not " + config.pathogen + ".");
      } else if (h.stage === "symptomatic") {
        parts.push("You have a persistent dry cough, aches, and a " + (h.feverC ?? 38.2).toFixed(1) + "°C fever; you should stay home and think about calling SAME 107.");
      } else if (h.stage === "severe") {
        parts.push("You have a high fever (" + (h.feverC ?? 38.9).toFixed(1) + "°C), heavy coughing, and chest tightness; you urgently need SAME 107 medical help.");
      } else if (h.stage === "treated") {
        parts.push("Paramedic " + nameOf(h.treatedBy ?? "") + " examined you, gave you surgical masks and paracetamol, and ordered strict home isolation.");
      } else if (h.stage === "recovered") {
        parts.push("You recently recovered from " + config.pathogen + " after home isolation.");
      }
      const myPlace = whereOf(agentId).place;
      if (myPlace) {
        const sickHere = agents.filter((other) => other.id !== agentId && whereOf(other.id).place === myPlace && (of(other.id).stage === "symptomatic" || of(other.id).stage === "severe"));
        if (sickHere.length) parts.push(sickHere.map((s) => s.name).join(" and ") + " here is visibly coughing and feverish.");
      }
      const r = dispatch.get(agentId);
      if (r) {
        if (r.status === "treating" && r.patientId) parts.push("You are on a SAME 107 house call examining " + nameOf(r.patientId) + "; wear N95, check breathing, and explain isolation clearly.");
        else if (r.status === "en_route" && r.patientId) parts.push("You are responding to a SAME 107 respiratory call for " + nameOf(r.patientId) + ".");
        else parts.push("You are on SAME 107 respiratory standby for Almagro.");
      }
      return parts.join(" ");
    },

    /** Priority bonus for rooms with active symptoms or a paramedic house call. */
    urgency(placeId: string, whereOf: (id: string) => Whereabouts): number {
      for (const state of dispatch.values()) if (state.status === "treating" && state.targetPlace === placeId) return 3;
      for (const agent of agents) {
        if (whereOf(agent.id).place !== placeId) continue;
        const stage = of(agent.id).stage;
        if (stage === "severe") return 3;
        if (stage === "symptomatic") return 2;
      }
      return 0;
    },

    /** Current stage snapshot for tests and diagnostics. */
    snapshot: (): Record<string, AgentHealth> => Object.fromEntries([...health].map(([id, state]) => [id, { ...state }])),
  };
}
