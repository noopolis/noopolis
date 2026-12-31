// Decoupled proximity & route-overlap encounter detection and passing speech for stairs, hallways, and streets.
// Works both with live 3D coordinates (browser) and route-progress fallbacks (headless runs).
import { bodyHearing, type Earshot, type Volume, type WakePerson } from "@noopolis/model";
import type { AgentMindSpec, EncounterRelation, NearbyEncounter, WorldView } from "./society-bodies.ts";
import { clockSec } from "./society-walking-party.ts";
import { speechTiming } from "./society-wake-policy.ts";
import { callsByName, questionForCompanion } from "./society-spoken-address.ts";
import { directedDeliveries, placedVoice, type Delivery, type HeardDetail, type SpeechDelivery } from "./society-speech-delivery.ts";
import type { AgentState } from "./society-world-types.ts";

export type { EncounterRelation, NearbyEncounter } from "./society-bodies.ts";

export interface PassingBody {
  id: string;
  moving: boolean;
  sleeping?: boolean | undefined;
  riding?: unknown;
  place?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  progress?: number | undefined;
  nearby?: readonly NearbyEncounter[] | undefined;
}

const SAME_BUILDING_STAIR_BAND = 0.28;
const STREET_PASS_BAND = 0.14;
const ENCOUNTER_COOLDOWN_MIN = 3;
/** Two who just met are not woken again when their way goes on somewhere else, from the stairs to the street. */
const TRANSITION_WAKE_GAP_MIN = 1;

/** Detects passing encounters from route progress when live 3D coordinates are absent (e.g. headless runs). */
export function detectRouteEncounters(
  bodies: readonly PassingBody[],
  sameBuilding: (a: string | undefined, b: string | undefined) => boolean,
): Map<string, NearbyEncounter[]> {
  const out = new Map<string, NearbyEncounter[]>();
  const add = (a: string, b: string, where: string): void => {
    const list = out.get(a) ?? [];
    if (!list.some((entry) => entry.id === b)) list.push({ id: b, where });
    out.set(a, list);
  };
  const active = bodies.filter((b) => b.moving && !b.sleeping && !b.riding);
  for (let i = 0; i < active.length; i += 1) {
    const a = active[i]!;
    const pa = a.progress ?? 0;
    for (let j = i + 1; j < active.length; j += 1) {
      const b = active[j]!;
      const pb = b.progress ?? 0;
      const aEgress = pa <= SAME_BUILDING_STAIR_BAND, aIngress = pa >= 1 - SAME_BUILDING_STAIR_BAND;
      const bEgress = pb <= SAME_BUILDING_STAIR_BAND, bIngress = pb >= 1 - SAME_BUILDING_STAIR_BAND;
      const sharedStairs = (aEgress && bEgress && sameBuilding(a.from, b.from))
        || (aIngress && bIngress && sameBuilding(a.to, b.to))
        || (aEgress && bIngress && sameBuilding(a.from, b.to))
        || (aIngress && bEgress && sameBuilding(a.to, b.from));
      if (sharedStairs) {
        add(a.id, b.id, "stairs");
        add(b.id, a.id, "stairs");
        continue;
      }
      const sameDir = a.from && a.to && a.from === b.from && a.to === b.to && Math.abs(pa - pb) <= STREET_PASS_BAND;
      const oppDir = a.from && a.to && a.from === b.to && a.to === b.from && Math.abs(pa + pb - 1) <= STREET_PASS_BAND;
      if (sameDir || oppDir) {
        add(a.id, b.id, "street");
        add(b.id, a.id, "street");
      }
    }
  }
  return out;
}

const PHRASES: Record<EncounterRelation, { stairs: string; hallway: string; street: string }> = {
  ahead: { stairs: "walking just ahead of you on the stairs", hallway: "just ahead of you in the hallway", street: "walking just ahead of you on the street" },
  behind: { stairs: "walking right behind you on the stairs", hallway: "right behind you in the hallway", street: "walking just behind you on the street" },
  together: { stairs: "on the stairs with you", hallway: "walking with you in the hallway", street: "walking alongside you on the street" },
  passing: { stairs: "passing on the stairs", hallway: "passing in the hallway", street: "passing on the street" },
};

/** Formats an encounter smoothly for natural wake perception ("passing on the stairs", "walking alongside you on the street"). */
export const passingPhrase = (where: string, relation: EncounterRelation = "passing"): string =>
  PHRASES[relation][where === "stairs" || where === "hallway" ? where : "street"];

const walksWith = (entry: NearbyEncounter): boolean => entry.relation !== undefined && entry.relation !== "passing";

/** Past this many metres a voice on the move carries by its real distance; closer, it is as clear as at one spot. */
const CLOSE_TALK_M = 3.5;

function passingSpots(entry: NearbyEncounter): [Earshot, Earshot] {
  const outside = entry.where === "street", spot = entry.where;
  if (entry.distanceM === undefined || entry.distanceM <= CLOSE_TALK_M) return [{ spot, outside }, { spot, outside }];
  return [{ spot, outside, xy: [0, 0] }, { spot: spot + ":far", outside, xy: [entry.distanceM, 0] }];
}

/** Resolves all awake passing encounters for every agent (prefers live 3D `where.nearby`, falls back to route progress). */
export function resolvePassingMap(agents: readonly AgentMindSpec[], view: WorldView): Map<string, NearbyEncounter[]> {
  const out = new Map<string, NearbyEncounter[]>();
  let hasLive = false;
  for (const agent of agents) {
    const near = view.where(agent.id).nearby;
    if (near !== undefined) {
      hasLive = true;
      if (near.length) out.set(agent.id, [...near]);
    }
  }
  if (hasLive) return out;
  const bodies: PassingBody[] = agents.map((agent) => ({ id: agent.id, ...view.where(agent.id) }));
  return detectRouteEncounters(bodies, (a, b) => Boolean(a && b && a === b));
}

/** Wakes both neighbors when they first stumble upon each other on stairs, hallway, or street (with a cooldown for each
 * kind of place). Walking on together into another kind of place is logged at once but wakes nobody mid-conversation. */
export function settleEncounters(
  agents: readonly AgentMindSpec[],
  view: WorldView,
  lastSeen: Map<string, number>,
  nameOf: (id: string) => string,
  wake: (id: string, why: string) => void,
  log: (kind: string, fields: Record<string, unknown>) => void,
): Map<string, NearbyEncounter[]> {
  const map = resolvePassingMap(agents, view);
  for (const [id, list] of map) {
    if (view.where(id).sleeping) continue;
    for (const entry of list) {
      if (view.where(entry.id).sleeping) continue;
      const pair = id < entry.id ? id + "|" + entry.id : entry.id + "|" + id;
      const spot = pair + "|" + entry.where, prev = lastSeen.get(spot), met = lastSeen.get(pair);
      if (prev !== undefined && Math.abs(view.minute - prev) < ENCOUNTER_COOLDOWN_MIN) continue;
      lastSeen.set(spot, view.minute);
      lastSeen.set(pair, view.minute);
      log("encounter", { agent: id, with: entry.id, where: entry.where, ...(entry.relation && { relation: entry.relation }) });
      if (met !== undefined && Math.abs(view.minute - met) <= TRANSITION_WAKE_GAP_MIN) continue;
      const how = walksWith(entry) ? "walking with " : "bumped into ";
      wake(id, how + nameOf(entry.id) + " on the " + entry.where);
      wake(entry.id, how + nameOf(id) + " on the " + entry.where);
    }
  }
  return map;
}

/** Lists nearby passersby in `WakePerson` format when an agent is walking on stairs, hallway, or street. */
export function passingPeople(
  id: string,
  nearby: readonly NearbyEncounter[],
  view: WorldView,
  nameOf: (agentId: string) => string,
  handles: ReadonlyMap<string, string>,
): WakePerson[] {
  return nearby
    .filter((entry) => !view.where(entry.id).sleeping)
    .map((entry) => ({
      name: nameOf(entry.id) + " @" + (handles.get(entry.id) ?? entry.id),
      staff: false,
      at: passingPhrase(entry.where, entry.relation),
      sitting: false,
    }));
}

/** Delivers aloud speech while passing someone on stairs, hallway, or street. */
export function speakPassing(args: {
  speaker: string;
  text: string;
  volume: Volume;
  to?: string | undefined;
  lineId: string;
  nearby: readonly NearbyEncounter[];
  passingNear: (speaker: string) => readonly NearbyEncounter[];
  view: WorldView;
  seed: string;
  specs: ReadonlyMap<string, AgentMindSpec>;
  state: ReadonlyMap<string, AgentState>;
  handles: ReadonlyMap<string, string>;
  nameOf: (id: string) => string;
  speech: SpeechDelivery;
  log: (kind: string, fields: Record<string, unknown>) => void;
}): { heardBy: string[]; heardDetails: HeardDetail[]; whereLabel: string } {
  const { speaker, text, volume, to, lineId, nearby, view, seed, specs, state, handles, nameOf, speech, log } = args;
  const whereLabel = nearby.find(e => e.id === to)?.where ?? nearby[0]?.where ?? "street";
  const placeKey = "passing:" + whereLabel;
  const { estimatedSpeechSec, untilSec } = speechTiming(seed, speaker, text, clockSec(view));
  log("say", { agent: speaker, estimatedSpeechSec, line: lineId, place: placeKey, volume, text, ...(to && { to }) });
  const own = state.get(speaker)?.said;
  if (own) { own.push({ untilSec, line: lineId, minute: view.minute, place: placeKey, text, ...(to && state.has(to) && { addressed: nameOf(to) }) }); if (own.length > 120) own.splice(0, own.length - 120); }
  const heardBy: string[] = [];
  const deliveries: Delivery[] = [];
  const prior = state.get(speaker)?.heard.at(-1);
  const now = clockSec(view);
  for (const entry of nearby) {
    const listener = state.get(entry.id);
    if (!listener || view.where(entry.id).sleeping) continue;
    const spec = specs.get(entry.id);
    const [from, at] = passingSpots(entry);
    const voice = placedVoice(false,
      { id: lineId, text, volume, speaker: nameOf(speaker), at: from },
      { id: entry.id, name: nameOf(entry.id), at, hearing: bodyHearing(spec?.senses), knows: (who) => who === nameOf(speaker) && (spec?.knows ?? []).includes(speaker) },
      0.85, seed,
    );
    if (!voice) continue;
    const { got } = voice;
    // Encounter distance determines audibility. A companion or the only
    // passerby may hear a remark intended for somebody else.
    // An exchange between two walkers can continue without repeating
    // names. The previous turn must actually have reached this speaker.
    const pair = nearby.length === 1 && walksWith(entry);
    const replying = pair && prior?.called && prior.place === placeKey && prior.band === "clear"
      && prior.untilSec !== undefined && now >= prior.untilSec && now - prior.untilSec <= 20
      && listener.said.at(-1)?.line === prior.line;
    const calls = (words: string) => callsByName(words, nameOf(entry.id), handles.get(entry.id), entry.id, specs.get(speaker)?.parents)
      || !!replying || (pair && questionForCompanion(words));
    const called = got.band !== "gist" && (to ? to === entry.id : calls(got.text));
    deliveries.push({ id: entry.id, listener, voiceOnly: spec?.senses?.body === "dog", ...(!to && called && { calledByWords: calls }),
      inRange: () => {
        const a = view.where(speaker), b = view.where(entry.id);
        if (!a.moving || !b.moving || a.sleeping || b.sleeping || a.riding || b.riding) return false;
        const current = args.passingNear(speaker).find(p => p.id === entry.id);
        return !!current && voice.carries(...passingSpots(current));
      },
      line: { ...got, startedSec: untilSec - estimatedSpeechSec, untilSec, line: lineId, minute: view.minute, place: placeKey, called, read: false, spot: whereLabel },
      why: got.band === "gist" ? undefined : !called ? "heard" : got.text.includes("?") ? "called?" : "called",
      ambient: !called });
    heardBy.push(entry.id);
  }
  const addressed = !!to || deliveries.some(d => d.line.called);
  const heardDetails = directedDeliveries(deliveries, to, nameOf).map(d => speech.receive(d, addressed));
  return { heardBy, heardDetails, whereLabel };
}
