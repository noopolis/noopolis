// How a place serves an agent's needs, read only from the society's declared places, groups and outdoor places
// through @noopolis/model placePurpose: home, food, shopping, care, social venue, work or school.
import { commonAreaGroup, isHousehold, placePurpose, tripSites, type PlaceKind, type Society } from "@noopolis/model";

export interface PlaceClassification {
  resolvedId?: string | undefined; isCommonArea: boolean;
  isHome: boolean; isFood: boolean; isCafe: boolean; isShop: boolean; isCare: boolean;
  isSocialVenue: boolean; isWork: boolean; isSchool?: boolean | undefined; needs: readonly string[];
}

function classifyFromNeeds(
  needs: readonly string[],
  resolvedId: string | undefined,
  isCommonArea: boolean,
  isHomeFlag: boolean,
  isCafeFlag: boolean,
): PlaceClassification {
  const isHome = isHomeFlag || needs.includes("home");
  const isFood = needs.includes("eating");
  const isShop = needs.includes("shopping");
  const isCare = needs.includes("care");
  const isSocialVenue = needs.includes("leisure") || isFood || needs.includes("worship") || isCommonArea;
  const isSchool = !isHome && needs.includes("school");
  const isWork = !isHome && (needs.includes("work") || isSchool);
  return { resolvedId, isCommonArea, isHome, isFood, isCafe: isCafeFlag, isShop, isCare, isSocialVenue, isWork, isSchool, needs };
}

function resolvePlaceId(society: Society | undefined, placeId: string | undefined, anchors?: Record<string, string>): {
  resolvedId?: string | undefined;
  isCommonArea: boolean;
} {
  if (!placeId) return { resolvedId: undefined, isCommonArea: false };
  const mapped = anchors?.[placeId] ?? society?.liveSession?.anchors?.[placeId] ?? placeId;
  const directGroup = commonAreaGroup(mapped);
  if (directGroup !== null) return { resolvedId: directGroup, isCommonArea: true };
  if (placeId.startsWith("shared_room_")) {
    if (society) {
      const site = tripSites(society).find((s) => s.id === placeId);
      if (site?.anchor) {
        const fromAnchor = commonAreaGroup(site.anchor);
        if (fromAnchor !== null) return { resolvedId: fromAnchor, isCommonArea: true };
      }
      let candidate = placeId.slice("shared_room_".length);
      const teamIds = new Set(society.teams.map((t) => t.id));
      while (candidate.endsWith("_area") && !teamIds.has(candidate)) candidate = candidate.slice(0, -"_area".length);
      return { resolvedId: candidate, isCommonArea: true };
    }
    return { resolvedId: placeId.slice("shared_room_".length), isCommonArea: true };
  }
  return { resolvedId: mapped, isCommonArea: false };
}

// The needs a place serves. Explicit affordances (including []) are authoritative: nothing is inferred from the
// household flag, building use or kind, and a shared room of a place that offers nothing is no social venue.
function placeNeedsOf(place: PlaceKind, household: boolean, cafe: boolean, resolvedId: string, isCommonArea: boolean): PlaceClassification {
  const needs = placePurpose(place).needs;
  if (place.affordances !== undefined) return classifyFromNeeds(needs, resolvedId, isCommonArea && needs.length > 0, false, false);
  return classifyFromNeeds(needs, resolvedId, isCommonArea, household, cafe);
}

// Classifies a place solely from the society's declared places, groups and outdoor places and @noopolis/model placePurpose.
export function classifyPlace(
  society: Society | undefined,
  placeId: string | undefined,
  anchors?: Record<string, string>,
  fallbackKind?: PlaceKind,
): PlaceClassification {
  const { resolvedId, isCommonArea } = resolvePlaceId(society, placeId, anchors);
  if (society && resolvedId) {
    const team = society.teams.find((t) => t.id === resolvedId);
    if (team) {
      const household = isHousehold(team);
      return placeNeedsOf({ use: team.buildingUse, kind: household ? "house" : team.mapSymbol, affordances: team.affordances },
        household, team.buildingUse === "cafe", team.id, isCommonArea);
    }
    const outdoor = society.outdoorPlaces?.find((p) => p.id === resolvedId);
    if (outdoor) return placeNeedsOf({ kind: outdoor.kind, affordances: outdoor.affordances }, false, outdoor.kind === "cafe", outdoor.id, isCommonArea);
    const declared = society.places?.find((p) => p.id === resolvedId);
    if (declared) return placeNeedsOf(declared, declared.kind === "house", declared.use === "cafe" || declared.kind === "cafe", declared.id, isCommonArea);
  }
  if (fallbackKind && (fallbackKind.use || fallbackKind.kind)) {
    const purpose = placePurpose(fallbackKind);
    const isCafe = fallbackKind.use === "cafe" || fallbackKind.kind === "cafe";
    return classifyFromNeeds(purpose.needs, resolvedId, isCommonArea, fallbackKind.kind === "house", isCafe);
  }
  return { resolvedId, isCommonArea, isHome: false, isFood: false, isCafe: false, isShop: false, isCare: false, isSocialVenue: isCommonArea, isWork: false, isSchool: false, needs: [] };
}
