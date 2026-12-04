// The exported project checks bundle this module's runtime code (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import { BUILDING_USES } from "../project/model-schema.ts";
import { cityHome, isometric, mindHome, projectCamera, romanEmpireHome } from "../project/orbit-camera.ts";
import type { GraphNode, Society, Team } from "../project/schema.ts";
import { createRendererRegistry, type SkinRule } from "./registry.ts";

export const isHousehold = (t: GraphNode | null | undefined): boolean => t?.mapSymbol === "house" || t?.groupType === "Household";
export const hasCity = (s: Society | null | undefined): boolean =>
  !!s?.teams.some(
    (t) =>
      ["house", "school", "office", "district"].includes(t.mapSymbol as string) ||
      isHousehold(t) ||
      Object.hasOwn(BUILDING_USES, t.buildingUse as string) ||
      t.sceneRenderer === "city",
  );
export const isDelegation = (g: Team): boolean =>
  g.summitRole === "delegation" ||
  /(?:member country|regional union(?: member)?) at the G(?:7|20) table\./i.test(g.description);

const streetModels = Object.freeze(["city", "metropolis", "building", "summit"]);

// The skin a project without an explicit skin gets. Files saved before every registry project named
// its skin rely on this; the checks run in this order and the first match wins.
export function detectSkin(s: Society, root: Team | undefined): string | undefined {
  if (root?.groupType === "Mind") return "mind";
  if (s.teams.some((t) => (!t.parentId || t.parentId === root?.id) && isDelegation(t))) return "summit";
  if (isHousehold(root) || (!root && s.projectType !== "organization" &&
      (hasCity(s) || (s.projectType === "society" && (s.teams.length || !s.people.length))))) return "city";
  if (s.projectType === "organization" || root?.groupType === "Organization" || (s.projectType === "team" && s.people.length > 0))
    return "building";
  return undefined;
}

// One rule per skin id. Each registry skin entry names one of these.
export const skinRules: readonly SkinRule[] = [
  { id: "mind", engine: "building", camera: () => mindHome, keepsRoot: () => true, matchesGroup: (t) => t.groupType === "Mind" },
  { id: "summit", engine: "building", camera: () => isometric, keepsRoot: () => true },
  {
    id: "city", engine: "street", embeds: streetModels, camera: () => ({ ...cityHome, orthographic: false }),
    keepsRoot: isHousehold, matchesGroup: isHousehold,
  },
  {
    id: "amsterdam", engine: "street", embeds: streetModels, camera: () => ({ ...cityHome, orthographic: false }),
    keepsRoot: isHousehold,
  },
  {
    id: "berlin", engine: "street", embeds: streetModels, camera: () => ({ ...cityHome, orthographic: false }),
    keepsRoot: isHousehold,
  },
  {
    id: "tokyo", engine: "street", embeds: streetModels, camera: () => ({ ...cityHome, orthographic: false }),
    keepsRoot: isHousehold,
  },
  {
    id: "metropolis", engine: "street", embeds: streetModels, camera: () => ({ ...cityHome, orthographic: false }),
    keepsRoot: isHousehold, architecture: true,
  },
  { id: "roman-empire", engine: "street", embeds: streetModels, camera: () => romanEmpireHome, keepsRoot: () => false, architecture: true },
  { id: "building", engine: "building", camera: () => isometric, keepsRoot: () => true, matchesGroup: (t) => t.groupType === "Organization" },
  { id: "hierarchy", engine: "hierarchy", camera: (s) => ({ orthographic: false, ...projectCamera(s) }), keepsRoot: () => false },
];

export const fallbackSkin = "hierarchy";
export const rendererRegistry = createRendererRegistry(skinRules, fallbackSkin, detectSkin);

// Skins drawn by the cutaway building engine: offices, summit halls and minds.
export const isBuildingSkin = (id: string | null | undefined): boolean => rendererRegistry.get(id)?.engine === "building";
