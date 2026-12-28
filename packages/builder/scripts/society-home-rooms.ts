// Maps an agent's indoor home spot or routine activity to a physical room name ("bedroom", "bathroom", "kitchen",
// "living room") for realistic room-to-room acoustics, room-aware presence, and in-sight household signs.
import type { PlaceKind } from "./society-bodies.ts";

const ACT_ROOM: Readonly<Record<string, string>> = {
  sleep: "bedroom", nap: "bedroom", read: "bedroom", bedroom: "bedroom",
  bath: "bathroom",
  eat: "kitchen", stove: "kitchen", fridge: "kitchen", sink: "kitchen", work: "kitchen", tinker: "kitchen", cook: "kitchen", kitchen: "kitchen",
  tv: "living room", sofa: "living room", game: "living room", meme: "living room", laugh: "living room",
  window: "living room", applaud: "living room", scroll: "living room", call: "living room", living: "living room",
};

/** Resolves an agent's physical room inside a home from its explicit spot or live routine activity. */
export function homeRoomOf(placeKind: PlaceKind | undefined, spot?: string, activity?: string): string | undefined {
  if (placeKind !== "home") return undefined;
  const s = (spot ?? "").toLowerCase();
  if (s) {
    if (/bed|dormitorio|child/.test(s)) return "bedroom";
    if (/bath|baño|toilet/.test(s)) return "bathroom";
    if (/kitchen|cocina|table|stove|fridge|sink/.test(s)) return "kitchen";
    if (/living|sofa|balcony|window|desk|sewing|tv/.test(s)) return "living room";
  }
  return activity ? ACT_ROOM[activity] : undefined;
}

/** True when a household sign is physically visible from `room` (e.g. fridge notes aren't read from bed or bathroom). */
export function homeSignVisible(signText: string, room: string | undefined): boolean {
  if (!room) return true;
  if (room === "bathroom") return false;
  if (room === "bedroom" && /\b(?:fridge|stove|counter|kitchen|hallway|door|living room|television)\b/i.test(signText)) return false;
  return true;
}
