import { hasCity, isHousehold } from "./city-layout.js";

export const sceneNames = { city: "City", building: "Building", summit: "Summit hall", hierarchy: "3D" };
export const sceneHash = (s) => {
  const k = sceneKind(s);
  return k === "hierarchy" ? "3d" : k;
};

export const isDelegation = (group) =>
  group.summitRole === "delegation" ||
  /(?:member country|regional union(?: member)?) at the G(?:7|20) table\./i.test(group.description);

export function sceneKind(s) {
  if (!s) return "hierarchy";
  if (Object.hasOwn(sceneNames, s.sceneRenderer)) return s.sceneRenderer;
  const root = s.teams.find((t) => t.id === s.rootGroupId);
  if (isHousehold(root)) return "city";
  if (s.projectType === "organization" || root?.groupType === "Organization") return "building";
  // Saved copies have fresh IDs and editable titles. The earlier presets recorded their purpose on each delegation.
  if (s.teams.some((t) => !t.parentId && isDelegation(t))) return "summit";
  return hasCity(s) ? "city" : "hierarchy";
}
