// The outfit of every agent in a project under a skin's character dressing. Looks only.
import type { Society, Team } from "../project/schema.ts";
import { outfitOf, type CharacterDressing, type OutfitId } from "./character-dressing.ts";
import { dressOf } from "../civics/civics-rules.ts";
import { periodOutfits } from "./roman-period-dress.ts";

/** The building uses of the groups a person belongs to, nearest first, then their enclosing groups'. */
function workplaceUses(teams: ReadonlyMap<string, Team>, teamIds: readonly string[]): string[] {
  const uses: string[] = [];
  for (const id of teamIds) {
    const seen = new Set<string>();
    for (let team = teams.get(id); team && !seen.has(team.id); team = team.parentId ? teams.get(team.parentId) : undefined) {
      seen.add(team.id);
      if (team.buildingUse) uses.push(team.buildingUse);
    }
  }
  return uses;
}

/** Person id to outfit; empty when the skin dresses no one. A skin that dresses by period answers for any id. */
export function societyOutfits(project: Pick<Society, "teams" | "people" | "civics">, dressing: CharacterDressing | undefined): Map<string, OutfitId> {
  const outfits = new Map<string, OutfitId>();
  if (!dressing) return outfits;
  if (dressing.period) return periodOutfits(project, dressing);
  const teams = new Map(project.teams.map((team) => [team.id, team]));
  for (const person of project.people) {
    const outfit = outfitOf(dressing, { id: person.id, civicRole: dressOf(project, person) }, workplaceUses(teams, person.teamIds));
    if (outfit) outfits.set(person.id, outfit);
  }
  return outfits;
}
