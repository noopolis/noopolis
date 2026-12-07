// The exported project checks bundle this module's runtime code (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import { BUILDING_USES } from "../project/model-schema.ts";
import { cityHome, isometric, mindHome, projectCamera } from "../project/orbit-camera.ts";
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
const street = { engine: "street", embeds: streetModels, camera: () => ({ ...cityHome, orthographic: false }), keepsRoot: isHousehold } as const;

// One rule per skin id. Each registry skin entry names one of these and repeats its engine and art set.
// A skin is looks only: its art set is the one look axis; the layout a world is laid out on is chosen apart.
export const skinRules: readonly SkinRule[] = [
  { id: "mind", engine: "building", artSet: "robot-head", camera: () => mindHome, keepsRoot: () => true, matchesGroup: (t) => t.groupType === "Mind" },
  { id: "summit", engine: "building", artSet: "summit-hall", camera: () => isometric, keepsRoot: () => true },
  { id: "city", ...street, artSet: "modern", matchesGroup: isHousehold },
  { id: "amsterdam", ...street, artSet: "amsterdam" },
  { id: "florence", ...street, artSet: "florence" },
  { id: "paris", ...street, artSet: "paris" },
  { id: "berlin", ...street, artSet: "berlin" },
  { id: "tokyo", ...street, artSet: "tokyo" },
  { id: "new-york", ...street, artSet: "modern" },
  { id: "rome", ...street, artSet: "roman" },
  { id: "athens", ...street, artSet: "athens" },
  { id: "pompeii", ...street, artSet: "roman" },
  { id: "evian", ...street, artSet: "evian" },
  { id: "doral", ...street, artSet: "doral" },
  { id: "metropolis", ...street, artSet: "modern" },
  { id: "building", engine: "building", artSet: "office", camera: () => isometric, keepsRoot: () => true, matchesGroup: (t) => t.groupType === "Organization" },
  { id: "hierarchy", engine: "hierarchy", artSet: "orbit", camera: (s) => ({ orthographic: false, ...projectCamera(s) }), keepsRoot: () => false },
];

// The skin a project that names none is drawn in, by its declared project type only. Never guessed from names
// or contents: every bundled project and every project the editor creates names its skin.
const typeSkins: Readonly<Record<string, string>> = Object.freeze({ society: "city", organization: "building", team: "hierarchy" });
export const defaultSkin = (project: Society): string => (project.projectType && typeSkins[project.projectType]) || fallbackSkin;

export const fallbackSkin = "hierarchy";
export const rendererRegistry = createRendererRegistry(skinRules, fallbackSkin, defaultSkin);

// Skins drawn by the cutaway building engine: offices, summit halls and minds.
export const isBuildingSkin = (id: string | null | undefined): boolean => rendererRegistry.get(id)?.engine === "building";
