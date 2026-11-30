import { BUILDING_USES } from "./model-schema.ts";
import type { Team } from "./schema.ts";

export const civicStyles: Record<string, { width: number; wall: string; trim: string; roof: string; noun: string }> = {
  hospital: { width: 6.2, wall: "#e0e5d7", trim: "#659687", roof: "#a6bdaf", noun: "hospital" },
  airport: { width: 6.6, wall: "#94b1b9", trim: "#688b99", roof: "#93a9a9", noun: "airport" },
  summit: { width: 6.4, wall: "#decaab", trim: "#bda071", roof: "#cfbd96", noun: "summit venue" },
};

export function buildingUse(team: Pick<Team, "name" | "buildingUse">, fallback = "office"): string {
  if (team.buildingUse !== undefined && Object.hasOwn(BUILDING_USES, team.buildingUse)) return team.buildingUse;
  // Imported designs can carry only the public name and the organization roster.
  const uses: [string, RegExp][] = [
    ["hospital", /\b(hospital|clinic)\b/i],
    ["airport", /\b(airport|airfield)\b/i],
    ["press", /\b(newsroom|newspaper|ledger)\b/i],
    ["market", /\bmarket\b/i],
    ["depot", /\b(transit|depot)\b/i],
    ["library", /\blibrary\b/i],
    ["archive", /\barchives?\b/i],
    ["granary", /\b(granary|granaries)\b/i],
    ["textiles", /\b(textiles?|fullers?|dyehouse)\b/i],
    ["workshop", /\b(repair|workshop|works)\b/i],
  ];
  return uses.find(([, pattern]) => pattern.test(team.name))?.[0] || fallback;
}
