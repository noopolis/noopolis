// SAME 107 house calls. A destination is a routing hint only. Visits require a fresh observation of both people.
import type { ContagionConfig } from "@noopolis/model";
import type { BodyGo, Whereabouts } from "./society-bodies.ts";

export type HealthStage = "susceptible" | "exposed" | "mild" | "symptomatic" | "severe" | "treated" | "recovered";

export interface AgentHealth {
  stage: HealthStage;
  exposedAt?: number | undefined;
  mildAt?: number | undefined;
  symptomAt?: number | undefined;
  calledAt?: number | undefined;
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
  /** When "llm", calling 107, isolation, dispatch, and triage are driven by the agent's own LLM verbs instead of scripts. */
  body?: "mechanical" | "llm" | undefined;
}

export interface ContagionHooks {
  log: (fields: Record<string, unknown>) => void;
  act: (agentId: string, text: string, reason: string, go?: BodyGo) => void;
  remember: (agentId: string, text: string) => void;
  placeName: (placeId: string) => string;
  /** Optional wakeup hook for LLM minds when clinical onset or an incoming 107 call happens. */
  wake?: (agentId: string, why: string) => void;
}

type Locate = (id: string) => Whereabouts;
type Trip = { targetPlace: string; lastActAt: number; stalledSince: number };
type Assignment =
  | (Trip & { status: "en_route"; patientId: string })
  | (Trip & { status: "returning"; isolating: boolean })
  | { status: "treating"; patientId: string; arrivedAt: number; targetPlace: string };

const RETRY = 15, TIMEOUT = 60;
const present = (where: Whereabouts, place: string): boolean => !where.moving && where.place === place;
export const symptomatic = (h: AgentHealth): boolean => h.stage === "symptomatic" || h.stage === "severe";

export function createDispatch(config: ContagionConfig, agents: readonly ContagionAgent[], responders: ReadonlySet<string>,
  of: (id: string) => AgentHealth, hooks: ContagionHooks) {
  const assignments = new Map<string, Assignment>();
  const retryAfter = new Map<string, number>();
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const name = (id: string): string => byId.get(id)?.name ?? id;
  const priority = (a: ContagionAgent): number => (of(a.id).stage === "severe" ? 2 : 0) + ((a.age ?? 35) >= config.vulnerableAge ? 1 : 0);
  let seq = 0;

  function step(minute: number, stamp: string, whereOf: Locate, rooms: ReadonlyMap<string, readonly string[]>): void {
    const go = (id: string, to: string, text: string, reason: string): void => {
      hooks.act(id, text, reason, { to, act_id: "health-" + id + "-" + Math.round(minute) + "-" + (++seq) });
    };
    const trip = (targetPlace: string): Trip => ({ targetPlace, lastActAt: minute, stalledSince: minute });

    // Record each automatic call once for mechanical households; LLM minds choose to phone 107 themselves.
    for (const agent of agents) {
      const h = of(agent.id);
      if (agent.body === "llm" || responders.has(agent.id) || !symptomatic(h) || h.calledAt !== undefined || h.dispatchAfter === undefined || minute < h.dispatchAfter) continue;
      h.calledAt = minute;
      const place = whereOf(agent.id).place;
      const text = agent.name + "’s household calls SAME 107 about persistent respiratory symptoms.";
      hooks.log({ event: "call_107", agent: agent.id, ...(place && { place }), stage: h.stage, pathogen: config.pathogen, text });
      hooks.remember(agent.id, "At " + stamp + ", " + text);
      for (const responderId of responders) if (byId.get(responderId)?.body === "llm") hooks.wake?.(responderId, "107 call for " + agent.name);
    }

    // Resolve existing trips for mechanical responders; LLM responders drive their own movement and triage via verbs.
    for (const id of responders) {
      if (byId.get(id)?.body === "llm") continue;
      const state = assignments.get(id), where = whereOf(id);
      const sick = symptomatic(of(id));
      if (state?.status === "returning" && state.isolating && !sick) {
        assignments.delete(id);
        continue;
      }
      const offDuty = sick && !(state?.status === "returning" && state.isolating);
      if (offDuty || (state?.status === "treating" && minute - state.arrivedAt >= config.visitMinutes)) {
        assignments.delete(id);
        const home = byId.get(id)?.home, base = sick ? home : config.dispatchBase ?? home;
        if (base && !where.moving && where.place !== base) {
          assignments.set(id, { ...trip(base), status: "returning", isolating: sick });
          if (sick) go(id, base, "returns home to isolate", "self-isolation");
          else go(id, base, "walks back to " + hooks.placeName(base), "SAME 107 standby");
        }
        continue;
      }
      if (!state || state.status === "treating") continue;
      if (state.status === "en_route" && !symptomatic(of(state.patientId))) {
        assignments.delete(id);
        continue;
      }
      if (where.moving) {
        state.stalledSince = minute;
        state.lastActAt = minute;
        continue;
      }
      if (state.status === "returning" && where.place === state.targetPlace) {
        assignments.delete(id);
        continue;
      }
      if (state.status === "en_route") {
        const patient = of(state.patientId), at = whereOf(state.patientId);
        if (where.place && present(at, where.place) && (!at.sleeping || patient.stage === "severe")) {
          const place = where.place;
          assignments.set(id, { status: "treating", patientId: state.patientId, targetPlace: place, arrivedAt: minute });
          const fever = patient.feverC ? patient.feverC.toFixed(1) + "°C" : "elevated temperature";
          const note = "At " + stamp + " in " + hooks.placeName(place) + ", paramedic " + name(id)
            + (at.sleeping ? " woke and examined " : " examined ") + name(state.patientId) + " (fever " + fever
            + "), handed out surgical masks and paracetamol, and ordered strict home isolation.";
          patient.stage = "treated";
          patient.treatedAt = minute;
          patient.treatedBy = id;
          hooks.log({ event: "triage", agent: id, to: state.patientId, place, pathogen: config.pathogen, text: note });
          hooks.act(id, (at.sleeping ? "wakes and examines " : "examines ") + name(state.patientId) + " and hands out surgical masks and isolation guidance", "SAME 107 triage");
          for (const other of rooms.get(place) ?? []) hooks.remember(other, note);
          continue;
        }
        if (at.place && !at.moving && at.place !== state.targetPlace && minute - state.stalledSince < TIMEOUT) {
          state.targetPlace = at.place;
          state.lastActAt = minute;
          if (where.place !== at.place) go(id, at.place, "redirects to " + hooks.placeName(at.place) + " for " + name(state.patientId), "107 dispatch");
          continue;
        }
      }
      // Retries never reset the deadline. Give other households a turn before retrying an unreachable call.
      if (minute - state.stalledSince >= TIMEOUT) {
        assignments.delete(id);
        if (state.status === "en_route") retryAfter.set(state.patientId, minute + RETRY);
      } else if (where.place !== state.targetPlace && minute - state.lastActAt >= RETRY) {
        state.lastActAt = minute;
        go(id, state.targetPlace, "tries again to reach " + hooks.placeName(state.targetPlace),
          sick ? "self-isolation" : state.status === "returning" ? "SAME 107 standby" : "SAME 107 dispatch");
      }
    }

    const claimed = new Set([...assignments.values()].flatMap((a) => a.status === "en_route" ? [a.patientId] : []));
    const waiting = agents.filter(({ id }) => {
      const h = of(id), at = whereOf(id);
      return h.calledAt !== undefined && symptomatic(h) && !claimed.has(id) && minute >= (retryAfter.get(id) ?? 0)
        && !!at.place && !at.moving && (!at.sleeping || h.stage === "severe");
    }).sort((a, b) => priority(b) - priority(a) || (of(a.id).dispatchAfter ?? 0) - (of(b.id).dispatchAfter ?? 0));
    for (const id of responders) {
      if (byId.get(id)?.body === "llm") continue;
      const where = whereOf(id);
      if (assignments.has(id) || symptomatic(of(id)) || where.moving) continue;
      const next = waiting.shift();
      if (!next) break;
      const place = whereOf(next.id).place;
      if (!place) continue;
      assignments.set(id, { ...trip(place), status: "en_route", patientId: next.id });
      const text = name(id) + " dispatches from SAME 107 to " + hooks.placeName(place) + " to check on " + next.name;
      hooks.log({ event: "dispatch", agent: id, to: next.id, place, pathogen: config.pathogen, text });
      hooks.remember(id, "At " + stamp + ", 107 dispatch sent you to " + hooks.placeName(place) + " to examine " + next.name + " for persistent respiratory symptoms.");
      if (where.place !== place) go(id, place, "responds to 107 call at " + hooks.placeName(place) + " for " + next.name, "SAME 107 dispatch");
    }
  }

  return {
    step,
    visiting(place: string, whereOf: Locate): boolean {
      for (const [id, state] of assignments) {
        if (state.status === "treating" && state.targetPlace === place && present(whereOf(id), place) && present(whereOf(state.patientId), place)) return true;
      }
      return false;
    },
    describe(id: string, whereOf?: Locate): string {
      if (symptomatic(of(id))) return "You are off duty and must self-isolate until recovered.";
      if (byId.get(id)?.body === "llm") {
        const pending = agents
          .filter((a) => !responders.has(a.id) && of(a.id).calledAt !== undefined && (symptomatic(of(a.id)) || of(a.id).stage === "mild"))
          .map((a) => {
            const p = whereOf?.(a.id).place;
            return a.name + (p ? " at " + hooks.placeName(p) : "") + " (" + of(a.id).stage + ")";
          });
        if (pending.length) {
          return "Pending SAME 107 calls: " + pending.join("; ")
            + ". Decide whether to go examine them and hand surgical masks or paracetamol to complete triage.";
        }
        return "You are on SAME 107 respiratory standby for Almagro.";
      }
      const state = assignments.get(id);
      if (state?.status === "treating") return "You are on a SAME 107 house call examining " + name(state.patientId) + "; wear N95, check breathing, and explain isolation clearly.";
      if (state?.status === "en_route") return "You are responding to a SAME 107 respiratory call for " + name(state.patientId) + ".";
      if (state?.status === "returning") return "You are returning to " + hooks.placeName(state.targetPlace) + ".";
      return "You are on SAME 107 respiratory standby for Almagro.";
    },
  };
}
