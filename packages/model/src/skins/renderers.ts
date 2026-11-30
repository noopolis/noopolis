// The exported project checks bundle this module's runtime code (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import { BUILDING_USES } from "../project/model-schema.ts";
import { cityHome, isometric, mindHome, projectCamera, romanEmpireHome } from "../project/orbit-camera.ts";
import type { GraphNode, Society, Team } from "../project/schema.ts";
import { createRendererRegistry } from "./registry.ts";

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

export const rendererRegistry = createRendererRegistry(
  [
    {
      id: "mind",
      engine: "building",
      camera: () => mindHome,
      keepsRoot: () => true,
      matchesGroup: (t) => t.groupType === "Mind",
      name: "Robot mind",
      previewTemplate: "preset-luna-mind",
      tab: "Mind",
      icon: "agent",
      description: "A robot head whose compartments hold the inner archetypes, with the persona speaking at the face.",
      matches: (s, root) => root?.groupType === "Mind",
    },
    {
      id: "summit",
      engine: "building",
      camera: () => isometric,
      keepsRoot: () => true,
      name: "World Summit",
      previewTemplate: "society-g7-world",
      tab: "Summit hall",
      icon: "globe",
      description: "A plenary with rooms for delegations and their briefing teams.",
      matches: (s, root) => s.teams.some((t) => (!t.parentId || t.parentId === root?.id) && isDelegation(t)),
    },
    {
      id: "city",
      engine: "street",
      embeds: streetModels,
      camera: () => ({ ...cityHome, orthographic: false }),
      keepsRoot: isHousehold,
      matchesGroup: isHousehold,
      name: "City",
      previewTemplate: "society-canal-ward",
      tab: "City",
      icon: "home",
      description: "Neighborhoods with homes, workplaces and shared streets.",
      matches: (s, root) =>
        isHousehold(root) ||
        (!root &&
          s.projectType !== "organization" &&
          (hasCity(s) || (s.projectType === "society" && (s.teams.length || !s.people.length)))),
    },
    {
      id: "metropolis",
      engine: "street",
      embeds: streetModels,
      camera: () => ({ ...cityHome, orthographic: false }),
      keepsRoot: isHousehold,
      architecture: true,
      name: "Metropolis",
      previewTemplate: "society-canal-metropolis",
      tab: "Metropolis",
      icon: "org",
      description: "Explore apartment floors, workplaces and the streets between them.",
      matches: () => false,
    },
    {
      id: "roman-empire",
      engine: "street",
      embeds: streetModels,
      camera: () => romanEmpireHome,
      keepsRoot: () => false,
      architecture: true,
      name: "Roman Empire",
      previewTemplate: "society-roman-empire",
      tab: "Empire",
      icon: "compass",
      description: "Follow roads across provinces, then enter a city to meet its residents.",
      matches: () => false,
    },
    {
      id: "building",
      engine: "building",
      camera: () => isometric,
      keepsRoot: () => true,
      matchesGroup: (t) => t.groupType === "Organization",
      name: "Office building",
      previewTemplate: "preset-ward-assembly",
      tab: "Building",
      icon: "org",
      description: "A cutaway building with floors, offices and a desk for each member.",
      matches: (s, root) => s.projectType === "organization" || root?.groupType === "Organization" ||
        (s.projectType === "team" && s.people.length > 0),
    },
    {
      id: "hierarchy",
      engine: "hierarchy",
      camera: (s) => ({ orthographic: false, ...projectCamera(s) }),
      keepsRoot: () => false,
      name: "Hierarchy",
      previewTemplate: "preset-local-newsroom",
      tab: "3D",
      icon: "relation",
      description: "An orbiting graph of groups, members and their relationships.",
      matches: () => false,
    },
  ],
  "hierarchy",
);

// Skins drawn by the cutaway building engine: offices, summit halls and minds.
export const isBuildingSkin = (id: string | null | undefined): boolean => rendererRegistry.get(id)?.engine === "building";
