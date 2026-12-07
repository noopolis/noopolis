import { CANVAS_LIMIT, teamFields, teamSnapshot, useSnapshot, validateSociety, chosenSkin, ownLayout, sceneKind, sceneLandscape } from "@noopolis/model";
import { absolute, bounds, buildScene, fitCivicRoles, isTile, savedPosition } from "@noopolis/model";
import type { CanvasFrame, CanvasScene, Point, Position, Society, Team, TeamSnapshot } from "@noopolis/model";
import type { LibraryItem, Template } from "./catalog-types.ts";

// The frame a team occupies in a scene.
function frameOf(scene: CanvasScene, id: string): CanvasFrame {
  const box = scene.byId.get(id);
  if (!box || isTile(box)) throw new Error("The canvas has no frame for " + id + ".");
  return box;
}
// A template laid out as a project of its own, so the canvas can measure it.
export const templateProject = (template: TeamSnapshot, id = ""): Society => ({ description: "", ...template, id });
// The project fields a root group's template keeps: everything but the graph, the identity and the world files.
function settingsOf(s: Society): Partial<Society> {
  const settings: Partial<Society> = { ...s };
  for (const key of ["teams", "people", "relations", "id", "name", "worldFiles", "follows"]) delete settings[key];
  return settings;
}

export function captureTemplate(s: Society, node: Society | Team, templateId?: string): Template {
  // A society with a root group is captured as that group. Remember the caller asked for the
  // society itself: the root swap happens before the checks that keep its preset and layout.
  const forSociety = node.id === s.id;
  if (s.rootGroupId && forSociety) node = s.teams.find((t) => t.id === s.rootGroupId) ?? node;
  let scene = buildScene(s),
    source = s,
    root: Team;
  const wrapping = (n: Society | Team): n is Society => n.id === s.id;
  if (wrapping(node)) {
    const team: Team = {
      ...teamFields(s.id, s.name, null, "gold"),
      groupType: "Organization",
      description: s.description,
      prompt: s.prompt,
      toolsets: s.toolsets,
      networks: s.networks,
      memory: s.memory,
    };
    root = team;
    source = {
      ...s,
      id: "",
      teams: [
        team,
        ...s.teams.map((t): Team =>
          t.parentId ? t : { ...t, parentId: team.id, position: { ...absolute(frameOf(scene, t.id)) } },
        ),
      ],
      people: s.people.map((p) => (p.teamIds.length ? p : { ...p, teamIds: [team.id] })),
    };
    scene = buildScene(source);
  } else root = node;
  const snapshot: Template = teamSnapshot(source, root, templateId);
  const savedRoot = snapshot.teams.find((t) => t.id === root.id);
  if (!savedRoot) throw new Error("The template lost its root group.");
  if (forSociety || node.id === s.rootGroupId) {
    const skin = chosenSkin(s) || sceneKind(s);
    if (skin !== "hierarchy" || chosenSkin(s)) savedRoot.sceneRenderer = skin;
  }
  if (savedRoot.sceneRenderer === "city") {
    const landscape = sceneLandscape(s, node);
    if (landscape) savedRoot.cityLandscape = landscape;
  }
  if (forSociety || node.id === s.rootGroupId) {
    const layout = ownLayout(s, s);
    if (layout) savedRoot.worldLayout = layout;
    if (s.blueprint) savedRoot.blueprint = s.blueprint;
  }
  if (forSociety) snapshot.societyPreset = structuredClone(s);
  if (node.id === s.rootGroupId) snapshot.projectSettings = structuredClone(settingsOf(s));
  if (node.id === s.rootGroupId && s.worldFiles) {
    snapshot.worldFiles = structuredClone(s.worldFiles);
    if (s.follows) snapshot.follows = structuredClone(s.follows);
  }
  snapshot.source = s.id + "/" + root.id;
  for (const t of snapshot.teams)
    t.position = t.id === root.id ? { x: 0, y: 0 } : savedPosition(frameOf(scene, t.id));
  return snapshot;
}

export function placeTemplate(
  s: Society, template: TeamSnapshot | null | undefined, parent: string | null = null, point: Point | null = null,
): string {
  if (!template) throw new Error("Choose a preset from the Library.");
  parent ||= s.rootGroupId || null;
  if (parent && !s.teams.some((t) => t.id === parent)) throw new Error("Choose a group in this society.");
  if (point && ![point.x, point.y].every(Number.isFinite))
    throw new Error("This preset cannot fit at that canvas position.");
  const layout = buildScene(templateProject(template));
  const root = layout.byId.get(template.root);
  if (!root?.node || isTile(root)) throw new Error("This preset is missing its root group.");
  const target = buildScene(s),
    used = bounds(target),
    gap = 96;
  let position: Position | undefined;
  if (parent && point) {
    const base = absolute(frameOf(target, parent));
    position = { x: Math.round(point.x - base.x), y: Math.round(point.y - base.y), space: "parent" };
  } else if (!parent) {
    let x = target.frames.length ? used.x + used.w + gap : 0;
    if (x + root.w > CANVAS_LIMIT) x = used.x - gap - root.w;
    const placed = { x: point?.x ?? x, y: point?.y ?? (target.frames.length ? used.y : 0) };
    const origin = absolute(root);
    for (const axis of ["x", "y"] as const) {
      const offsets = layout.frames.map((f) => absolute(f)[axis] - origin[axis]);
      const low = -CANVAS_LIMIT - Math.min(...offsets),
        high = CANVAS_LIMIT - Math.max(...offsets);
      if (low > high) throw new Error("This preset cannot fit at that canvas position.");
      placed[axis] = Math.round(Math.max(low, Math.min(high, placed[axis])));
    }
    position = placed;
  }
  const teams = template.teams.map((t) => {
    const team = { ...t };
    delete team.position;
    const at = t.id === root.id ? position : savedPosition(frameOf(layout, t.id));
    return at ? { ...team, position: at } : team;
  });
  const next = { ...s, teams: [...s.teams], people: [...s.people], relations: [...s.relations] };
  const id = useSnapshot(next, { ...template, teams }, parent);
  // Agents keep a role only where this project's catalog holds it.
  fitCivicRoles(next);
  validateSociety(next);
  Object.assign(s, { teams: next.teams, people: next.people, relations: next.relations });
  return id;
}

// The project a Library item shows: its saved society, or the teams it carries.
export function libraryDesign(item: LibraryItem): Society | undefined {
  if (item.societyPreset) return item.societyPreset;
  if (!item.teams) {
    const definition = item.definition || item.cached;
    return definition && "society" in definition ? definition.society : undefined;
  }
  const root = item.teams.find(t => t.id === item.root);
  if (!root) return undefined;
  const settings = item.projectSettings;
  const design: Society = {
    description: "",
    ...settings, id: item.id, name: item.name,
    projectType: root.groupType === "Organization" || item.marketplaceSlug ? "organization" : "team",
    rootGroupId: root.id, teams: item.teams, people: item.people ?? [], relations: item.relations ?? [],
  };
  const sceneRenderer = root.sceneRenderer || settings?.sceneRenderer || item.skin;
  const cityLandscape = (typeof root.cityLandscape === "string" && root.cityLandscape) || settings?.cityLandscape;
  const worldLayout = root.worldLayout || settings?.worldLayout || item.layout, blueprint = root.blueprint || settings?.blueprint;
  const behavior = settings?.behavior || item.behavior;
  if (sceneRenderer) design.sceneRenderer = sceneRenderer;
  if (worldLayout) design.worldLayout = worldLayout;
  if (blueprint) design.blueprint = blueprint;
  if (behavior) design.behavior = behavior;
  if (cityLandscape) design.cityLandscape = cityLandscape;
  return design;
}

export function coverKind(project: Society | null | undefined, category: string): string {
  if (category === "families") return "house";
  if (category === "teams") return "chart";
  const skin = project && sceneKind(project);
  if (skin && skin !== "hierarchy") return skin;
  return category === "organizations" ? "building" : "city";
}
