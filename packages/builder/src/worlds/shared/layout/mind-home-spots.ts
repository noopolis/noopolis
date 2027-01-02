// Live per-agent indoor home room and venue section choices emitted by autonomous LLM bodies.
// Keeps 3D avatars (`live-anchors.ts` / `house-routines.ts` / `venue-browse-spot.ts`) and mind perception unified.
import type { Anchor } from "./live-anchor-types.ts";
import { clearMindDishes } from "./mind-dishes.ts";
import { clearMindGestures } from "./mind-gestures.ts";
import { clearThings } from "./mind-things.ts";

export type MindHouseRoom = "bedroom" | "kitchen" | "living" | "bath";

interface HomeSpotEntry { place: string; room: MindHouseRoom; onBed?: boolean }
interface VenueSpotEntry { place: string; spot: string }

/** What somebody does with a thing, in a room at home (`room`) or anywhere else they are, as at the till. */
export interface MindHomeAction { place: string; room?: MindHouseRoom; prop: string; action: string; untilMs?: number; startedSec?: number; untilSec?: number }

let mindControlled = new Set<string>();
const typing = new Set<string>();
const typingObservers = new Set<() => void>();
export function onMindTyping(listener: () => void) {
  typingObservers.add(listener);
  return () => { typingObservers.delete(listener); };
}
export const isMindTyping = (agent: string) => mindControlled.has(agent) && typing.has(agent);
export function noteMindTyping(agent: string, active: boolean): void {
  const next = active && mindControlled.has(agent);
  if (typing.has(agent) === next) return;
  if (next) typing.add(agent);
  else typing.delete(agent);
  for (const notify of typingObservers) notify();
}
let currentSimSec: number | undefined;
const homeActions = new Map<string, MindHomeAction>();
export function noteMindControlled(agents: readonly string[]): void {
  mindControlled = new Set(agents);
  for (const id of typing) if (!mindControlled.has(id)) noteMindTyping(id, false);
}
export function isMindControlled(agent: string): boolean {
  return mindControlled.has(agent);
}
export function noteMindSimTime(simSec: number): void {
  if (Number.isFinite(simSec)) currentSimSec = simSec;
}

/** Lying awake on the bed: by the words of the act. */
export const liesDown = (prop: string, action: string): boolean => prop === "bed" && /^(?:lie down|stretch out|rest)$/.test(action);

/** An act begins, or ends where it lasts no longer; `elapsedSec` is how long it has run already. */
export function noteMindHomeAction(agent: string, place: string, room: string, prop: string, action: string, durationSec?: number, elapsedSec = 0): void {
  const mapped = toHouseRoomType(room);
  if (!agent || !place || !mapped && homeSpots.get(agent)?.place === place) return;
  if (durationSec === 0) { homeActions.delete(agent); return; }
  if (mapped) noteMindHomeSpot(agent, place, room, prop === "bed" ? liesDown(prop, action) : mindOnBed(agent, place));
  const timing = durationSec === undefined ? {}
    : currentSimSec !== undefined ? { startedSec: currentSimSec - elapsedSec, untilSec: currentSimSec + durationSec }
      : { untilMs: Date.now() + durationSec * 1000 };
  homeActions.set(agent, { place, ...(mapped && { room: mapped }), prop, action, ...timing });
}

export function mindHomeAction(agent: string, place: string | undefined): MindHomeAction | undefined {
  const entry = homeActions.get(agent);
  if (!entry) return undefined;
  const expiredSim = entry.untilSec !== undefined && currentSimSec !== undefined
    && (currentSimSec >= entry.untilSec || (entry.startedSec !== undefined && currentSimSec < entry.startedSec - 5));
  const expiredWall = entry.untilMs !== undefined && Date.now() >= entry.untilMs;
  if ((place && entry.place !== place) || expiredSim || expiredWall) {
    homeActions.delete(agent);
    return undefined;
  }
  return entry;
}

interface Transition extends HomeSpotEntry { prevRoom: MindHouseRoom; prevOnBed?: boolean; changedAtMin: number; prevAction?: MindHomeAction }
const homeSpots = new Map<string, HomeSpotEntry | Transition>();

export function mindOnBed(agent: string, place: string): boolean {
  const entry = homeSpots.get(agent);
  return entry?.place === place && entry.onBed === true;
}

export function mindHomeTransition(agent: string, place: string | undefined): Transition | undefined {
  const entry = homeSpots.get(agent);
  if (!entry || entry.place !== place || !("prevRoom" in entry)) return undefined;
  const age = (currentSimSec ?? 0) - entry.changedAtMin * 60;
  return age >= -1e-6 && age <= 40 ? entry : undefined;
}
/** The change of room that `minute` still comes before: a drawn moment trails the news, and the room, the place in it
 * and the act are then all still the old ones. */
export function mindHomeBefore(agent: string, place: string | undefined, minute: number | undefined): Transition | undefined {
  const entry = minute === undefined ? undefined : mindHomeTransition(agent, place);
  const before = entry ? (entry.changedAtMin - minute! + 1440) % 1440 : 0;
  return before > 1e-8 && before <= 1 ? entry : undefined;
}
let settled = 0;
/** Everybody is where they are said to be, and was before: a run that starts in the middle of an act shows no walk to it.
 * With `walks`, whoever is on the way between two rooms at that moment still is. */
export function settleMindHomes(walks = false): void {
  settled++;
  if (!walks) for (const [agent, { place, room, onBed }] of homeSpots) homeSpots.set(agent, { place, room, ...(onBed && { onBed }) });
}
/** Changes whenever the bodies at home must be placed at once (`settleMindHomes`). */
export const mindHomesSettled = (): number => settled;
const venueSpots = new Map<string, VenueSpotEntry>();
const sleepOverrides = new Map<string, boolean>();

/** Maps a natural home room name ("kitchen", "living room", "bedroom", "bathroom") to a 3D home room type. */
export function toHouseRoomType(room: string | undefined): MindHouseRoom | undefined {
  const clean = (room ?? "").trim().toLowerCase().replace(/^the\s+/, "");
  if (clean === "kitchen") return "kitchen";
  if (clean === "living" || clean === "living room") return "living";
  if (clean === "bedroom" || clean === "bed") return "bedroom";
  if (clean === "bath" || clean === "bathroom") return "bath";
  return undefined;
}

/** Records an autonomous agent's chosen home room OR indoor venue section (e.g. supermarket aisle/checkout). */
export function noteMindHomeSpot(agent: string, place: string, room: string, onBed = false): void {
  if (!agent || !place || !room) return;
  const mapped = toHouseRoomType(room);
  const current = mindHomeAction(agent, place), spot = room.trim().toLowerCase();
  if (current && (current.room !== mapped || !mapped && venueSpots.get(agent)?.spot !== spot)) homeActions.delete(agent);
  if (mapped) {
    const prev = homeSpots.get(agent);
    if (prev?.place !== place || prev.room !== mapped) {
      homeSpots.set(agent, prev?.place === place && currentSimSec !== undefined
        ? { place, room: mapped, prevRoom: prev.room, ...(prev.onBed && { prevOnBed: true }),
          changedAtMin: currentSimSec / 60, ...(current && { prevAction: current }) }
        : { place, room: mapped });
    }
    const entry = homeSpots.get(agent)!;
    if (mapped === "bedroom" && onBed) entry.onBed = true;
    else delete entry.onBed;
    venueSpots.delete(agent);
  } else {
    venueSpots.set(agent, { place, spot });
    homeSpots.delete(agent);
  }
}

/** Records physiological / LLM sleep state for an autonomous agent and anchors waking bodies in bedroom until they move. */
export function noteMindSleep(agent: string, asleep: boolean, homePlace?: string): void {
  if (!agent) return;
  sleepOverrides.set(agent, asleep);
  if (asleep) {
    noteMindTyping(agent, false);
    homeActions.delete(agent);
    homeSpots.delete(agent);
    venueSpots.delete(agent);
  } else if (homePlace && !homeSpots.has(agent) && venueSpots.get(agent)?.place !== homePlace) { // whoever is at work has no bedroom there
    homeSpots.set(agent, { place: homePlace, room: "bedroom" });
  }
}

/** Explicit sleep override emitted by an autonomous agent's physiology/mind, or undefined when mechanical clock rules. */
export const mindSleepOverride = (agent: string): boolean | undefined => sleepOverrides.get(agent);

/** Clears one agent's chosen indoor spot (e.g. on sleep/departure) or all agents (including sleep overrides) on reset/stop. */
export function clearMindHomeSpots(agent?: string): void {
  if (agent) {
    noteMindTyping(agent, false);
    homeActions.delete(agent);
    homeSpots.delete(agent);
    venueSpots.delete(agent);
  } else {
    homeActions.clear();
    mindControlled.clear();
    for (const id of typing) noteMindTyping(id, false);
    currentSimSec = undefined;
    homeSpots.clear();
    venueSpots.clear();
    sleepOverrides.clear();
    clearMindGestures();
    clearMindDishes();
    clearThings();
  }
}

// Inspecting a frame must not clear a newer spot or a task in progress.
export function observedHomeRoom(agent: string, place: string) {
  const entry = homeSpots.get(agent);
  return entry?.place === place ? entry.room : undefined;
}

/** The agent's active LLM-chosen room inside home `place`, clearing stale entries once the agent leaves home. */
export function mindHomeRoom(agent: string, place: string | undefined): MindHouseRoom | undefined {
  const entry = homeSpots.get(agent);
  if (!entry) return undefined;
  if (place && entry.place !== place) {
    homeActions.delete(agent);
    homeSpots.delete(agent);
    return undefined;
  }
  return entry.room;
}

/** The agent's active LLM-chosen section inside venue `place` (e.g. "aisle 1", "dairy cold case", "checkout"). */
export function mindVenueSpot(agent: string, place: string | undefined): string | undefined {
  const entry = venueSpots.get(agent);
  if (!entry) return undefined;
  if (place && entry.place !== place) {
    venueSpots.delete(agent);
    return undefined;
  }
  return entry.spot;
}

/** Read the live door separately from the cached indoor seat, including when a route asks for its origin. */
export function mindEntrance(agent: string, place: string | undefined, anchor: Anchor): Anchor {
  const spot = venueSpots.get(agent);
  if (spot?.place !== place || spot?.spot !== "outside" || anchor.offstage || !anchor.door) return anchor;
  return { at: anchor.door, outside: true, ...(anchor.siteId && { siteId: anchor.siteId }) };
}
