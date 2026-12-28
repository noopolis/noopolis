// Maps an agent's indoor home spot or routine activity to a physical room name ("bedroom", "bathroom", "kitchen",
// "living room") for realistic room-to-room acoustics, indoor walking, room-aware presence, and in-sight home signs.
import type { PlaceKind } from "./society-bodies.ts";

export const HOME_ROOMS = ["kitchen", "living room", "bedroom", "bathroom"] as const;
export type HomeRoom = (typeof HOME_ROOMS)[number];

const ACT_ROOM: Readonly<Record<string, HomeRoom>> = {
  sleep: "bedroom", nap: "bedroom", read: "bedroom", bedroom: "bedroom",
  bath: "bathroom", bathroom: "bathroom",
  eat: "kitchen", stove: "kitchen", fridge: "kitchen", sink: "kitchen", work: "kitchen", tinker: "kitchen", cook: "kitchen", kitchen: "kitchen",
  tv: "living room", sofa: "living room", game: "living room", meme: "living room", laugh: "living room",
  window: "living room", applaud: "living room", scroll: "living room", call: "living room", living: "living room",
};

/** Resolves a natural destination phrase ("kitchen", "the bathroom", "living") to a canonical home room name. */
export function resolveHomeRoom(input: string): HomeRoom | undefined {
  const clean = input.trim().toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ");
  if (clean === "kitchen" || clean === "cocina") return "kitchen";
  if (clean === "living room" || clean === "living" || clean === "sofa") return "living room";
  if (clean === "bedroom" || clean === "bed" || clean === "dormitorio") return "bedroom";
  if (clean === "bathroom" || clean === "bath" || clean === "toilet" || clean === "baño") return "bathroom";
  return undefined;
}

/** Resolves an agent's physical room inside a home from sleep state, explicit spot, or live routine activity.
 * Defaults awake home residents without a specific room tag to `"living room"` so walls never fall back to 1m. */
export function homeRoomOf(placeKind: PlaceKind | undefined, spot?: string, activity?: string, sleeping?: boolean): HomeRoom | undefined {
  if (placeKind !== "home") return undefined;
  if (sleeping) return "bedroom";
  const s = (spot ?? "").toLowerCase();
  if (s) {
    if (/bed|dormitorio|child/.test(s)) return "bedroom";
    if (/bath|baño|toilet/.test(s)) return "bathroom";
    if (/kitchen|cocina|table|stove|fridge|sink/.test(s)) return "kitchen";
    if (/living|sofa|balcony|window|desk|sewing|tv/.test(s)) return "living room";
  }
  return activity ? ACT_ROOM[activity] : undefined;
}

/** Other rooms inside a home that an agent can walk into using `go`. */
export function homeRoomExits(placeKind: PlaceKind | undefined, currentRoom: string | undefined): HomeRoom[] {
  return placeKind === "home" ? HOME_ROOMS.filter((room) => room !== currentRoom) : [];
}

/** True when a household sign is physically visible from `room` (e.g. fridge notes aren't read from bed or bathroom). */
export function homeSignVisible(signText: string, room: string | undefined): boolean {
  if (!room) return true;
  if (room === "bathroom") return false;
  if (room === "bedroom" && /\b(?:fridge|stove|counter|kitchen|hallway|door|living room|television)\b/i.test(signText)) return false;
  return true;
}
