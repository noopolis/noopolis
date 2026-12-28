// Live per-agent indoor home room choices emitted by autonomous LLM bodies.
// Keeps 3D home avatars (`live-anchors.ts` / `house-routines.ts`) and mind perception (`mind-bridge.ts`) unified.
export type MindHouseRoom = "bedroom" | "kitchen" | "living" | "bath";

interface MindSpotEntry { place: string; room: MindHouseRoom }
const spots = new Map<string, MindSpotEntry>();

/** Maps a natural room name ("kitchen", "living room", "bedroom", "bathroom") to a 3D home room type. */
export function toHouseRoomType(room: string | undefined): MindHouseRoom | undefined {
  const clean = (room ?? "").trim().toLowerCase().replace(/^the\s+/, "");
  if (clean === "kitchen") return "kitchen";
  if (clean === "living" || clean === "living room") return "living";
  if (clean === "bedroom" || clean === "bed") return "bedroom";
  if (clean === "bath" || clean === "bathroom") return "bath";
  return undefined;
}

/** Records an autonomous agent's chosen room inside its current home. */
export function noteMindHomeSpot(agent: string, place: string, room: string): void {
  const mapped = toHouseRoomType(room);
  if (agent && place && mapped) spots.set(agent, { place, room: mapped });
}

/** Clears one agent's chosen home room (e.g. on sleep/departure) or all agents on reset/stop. */
export function clearMindHomeSpots(agent?: string): void {
  if (agent) spots.delete(agent);
  else spots.clear();
}

/** The agent's active LLM-chosen room inside `place`, clearing stale entries once the agent leaves home. */
export function mindHomeRoom(agent: string, place: string | undefined): MindHouseRoom | undefined {
  const entry = spots.get(agent);
  if (!entry) return undefined;
  if (place && entry.place !== place) {
    spots.delete(agent);
    return undefined;
  }
  return entry.room;
}
