// Live per-agent indoor home room and venue section choices emitted by autonomous LLM bodies.
// Keeps 3D avatars (`live-anchors.ts` / `house-routines.ts` / `venue-browse-spot.ts`) and mind perception unified.
export type MindHouseRoom = "bedroom" | "kitchen" | "living" | "bath";

interface HomeSpotEntry { place: string; room: MindHouseRoom }
interface VenueSpotEntry { place: string; spot: string }

const homeSpots = new Map<string, HomeSpotEntry>();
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
export function noteMindHomeSpot(agent: string, place: string, room: string): void {
  if (!agent || !place || !room) return;
  const mapped = toHouseRoomType(room);
  if (mapped) {
    homeSpots.set(agent, { place, room: mapped });
    venueSpots.delete(agent);
  } else {
    venueSpots.set(agent, { place, spot: room.trim().toLowerCase() });
    homeSpots.delete(agent);
  }
}

/** Records physiological / LLM sleep state for an autonomous agent and anchors waking bodies in bedroom until they move. */
export function noteMindSleep(agent: string, asleep: boolean, homePlace?: string): void {
  if (!agent) return;
  sleepOverrides.set(agent, asleep);
  if (asleep) {
    homeSpots.delete(agent);
    venueSpots.delete(agent);
  } else if (homePlace && !homeSpots.has(agent)) {
    homeSpots.set(agent, { place: homePlace, room: "bedroom" });
  }
}

/** Explicit sleep override emitted by an autonomous agent's physiology/mind, or undefined when mechanical clock rules. */
export const mindSleepOverride = (agent: string): boolean | undefined => sleepOverrides.get(agent);

/** Clears one agent's chosen indoor spot (e.g. on sleep/departure) or all agents (including sleep overrides) on reset/stop. */
export function clearMindHomeSpots(agent?: string): void {
  if (agent) {
    homeSpots.delete(agent);
    venueSpots.delete(agent);
  } else {
    homeSpots.clear();
    venueSpots.clear();
    sleepOverrides.clear();
  }
}

/** The agent's active LLM-chosen room inside home `place`, clearing stale entries once the agent leaves home. */
export function mindHomeRoom(agent: string, place: string | undefined): MindHouseRoom | undefined {
  const entry = homeSpots.get(agent);
  if (!entry) return undefined;
  if (place && entry.place !== place) {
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
