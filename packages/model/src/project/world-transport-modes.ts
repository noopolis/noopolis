import type { Society } from "./schema.ts";

// Resident trip values retain their display spelling in the project and use
// native lower-case modes in Simfile. Unrecognized authored modes stay intact.
export const localTravelModes: Record<string, string> = {
  walk: "Walk", bicycle: "Bicycle", car: "Car", horse: "Horse", cart: "Cart", boat: "Boat",
};
const aliases: Record<string, string> = { walking: "walk", foot: "walk", bike: "bicycle", cycle: "bicycle", drive: "car",
  driving: "car", mount: "horse", rail: "train" };
export function travelModeId(value: unknown): string {
  const name = String(value || "").trim().toLowerCase();
  return Object.hasOwn(aliases, name) ? aliases[name] as string : name;
}

export function readLocalTravelModes(project: Pick<Society, "liveSession">): string[] | undefined {
  const modes: unknown = project.liveSession?.travelModes;
  if (modes === undefined) return;
  if (!Array.isArray(modes) || !modes.includes("walk") || new Set(modes).size !== modes.length ||
      modes.some(id => typeof id !== "string" || !Object.hasOwn(localTravelModes, id))) throw Error("Choose supported travel modes and keep walking available.");
  return modes;
}

export function permittedTripMode(mode: string, selection: string[] | null | undefined): string {
  const id = travelModeId(mode);
  if (!selection || !Object.hasOwn(localTravelModes, id) || selection.includes(id)) return mode;
  const equivalents: Record<string, string> = { bicycle: "horse", car: "cart", horse: "bicycle", cart: "car" };
  const equivalent = equivalents[id];
  return equivalent && selection.includes(equivalent) ? localTravelModes[equivalent] ?? "Walk" : "Walk";
}
