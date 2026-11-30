import { CANVAS_LIMIT, teamFields, teamSnapshot, useSnapshot, validateSociety, chosenSkin, sceneKind, sceneLandscape, sceneArchitecture } from "@noopolis/model";
import { absolute, bounds, buildScene, savedPosition } from "@noopolis/model";
import { skins } from "../worlds/contract/index.ts";

export function captureTemplate(s, node, templateId) {
  if (s.rootGroupId && node.id === s.id) node = s.teams.find((t) => t.id === s.rootGroupId);
  let scene = buildScene(s),
    source = s,
    root = node;
  if (node.id === s.id) {
    root = {
      ...teamFields(s.id, s.name, null, "gold"),
      groupType: "Organization",
      description: s.description,
      prompt: s.prompt,
      toolsets: s.toolsets,
      networks: s.networks,
      memory: s.memory,
    };
    source = {
      ...s,
      id: "",
      teams: [
        root,
        ...s.teams.map((t) =>
          t.parentId ? t : { ...t, parentId: root.id, position: absolute(scene.byId.get(t.id)) },
        ),
      ],
      people: s.people.map((p) => (p.teamIds.length ? p : { ...p, teamIds: [root.id] })),
    };
    scene = buildScene(source);
  }
  const snapshot = teamSnapshot(source, root, templateId);
  const savedRoot = snapshot.teams.find((t) => t.id === root.id);
  if (node.id === s.id || node.id === s.rootGroupId) {
    const skin = chosenSkin(s) || sceneKind(s);
    if (skin !== "hierarchy" || chosenSkin(s)) savedRoot.sceneRenderer = skin;
  }
  if (savedRoot.sceneRenderer === "city") {
    const landscape = sceneLandscape(s, node);
    if (landscape) savedRoot.cityLandscape = landscape;
  }
  if (skins.get(savedRoot.sceneRenderer)?.architecture || node.cityArchitecture)
    savedRoot.cityArchitecture = sceneArchitecture(s, node);
  if (node.id === s.id) snapshot.societyPreset = structuredClone(s);
  if (node.id === s.rootGroupId) {
    const { teams, people, relations, id, name, worldFiles, follows, ...settings } = s;
    snapshot.projectSettings = structuredClone(settings);
  }
  if (node.id === s.rootGroupId && s.worldFiles) {
    snapshot.worldFiles = structuredClone(s.worldFiles);
    if (s.follows) snapshot.follows = structuredClone(s.follows);
  }
  snapshot.source = s.id + "/" + root.id;
  for (const t of snapshot.teams)
    t.position = t.id === root.id ? { x: 0, y: 0 } : savedPosition(scene.byId.get(t.id));
  return snapshot;
}

export function placeTemplate(s, template, parent = null, point = null) {
  if (!template) throw new Error("Choose a preset from the Library.");
  parent ||= s.rootGroupId || null;
  if (parent && !s.teams.some((t) => t.id === parent)) throw new Error("Choose a group in this society.");
  if (point && ![point.x, point.y].every(Number.isFinite))
    throw new Error("This preset cannot fit at that canvas position.");
  const layout = buildScene({ ...template, id: "" });
  const root = layout.byId.get(template.root);
  if (!root?.node) throw new Error("This preset is missing its root group.");
  const target = buildScene(s),
    used = bounds(target),
    gap = 96;
  let position;
  if (parent && point) {
    const base = absolute(target.byId.get(parent));
    position = { x: Math.round(point.x - base.x), y: Math.round(point.y - base.y), space: "parent" };
  } else if (!parent) {
    let x = target.frames.length ? used.x + used.w + gap : 0;
    if (x + root.w > CANVAS_LIMIT) x = used.x - gap - root.w;
    position = { x: point?.x ?? x, y: point?.y ?? (target.frames.length ? used.y : 0) };
    const origin = absolute(root);
    for (const axis of ["x", "y"]) {
      const offsets = layout.frames.map((f) => absolute(f)[axis] - origin[axis]);
      const low = -CANVAS_LIMIT - Math.min(...offsets),
        high = CANVAS_LIMIT - Math.max(...offsets);
      if (low > high) throw new Error("This preset cannot fit at that canvas position.");
      position[axis] = Math.round(Math.max(low, Math.min(high, position[axis])));
    }
  }
  const teams = template.teams.map((t) => {
    const { position: oldPosition, ...team } = t;
    const at = t.id === root.id ? position : savedPosition(layout.byId.get(t.id));
    return at ? { ...team, position: at } : team;
  });
  const next = { ...s, teams: [...s.teams], people: [...s.people], relations: [...s.relations] };
  const id = useSnapshot(next, { ...template, teams }, parent);
  validateSociety(next);
  Object.assign(s, { teams: next.teams, people: next.people, relations: next.relations });
  return id;
}

// The project a Library item shows: its saved society, or the teams it carries.
export function libraryDesign(item) {
  if (item.societyPreset) return item.societyPreset;
  if (!item.teams) return (item.definition || item.cached)?.society;
  const root = item.teams.find(t => t.id === item.root);
  return {
    ...item.projectSettings, id: item.id, name: item.name,
    projectType: root.groupType === "Organization" || item.marketplaceSlug ? "organization" : "team",
    rootGroupId: root.id, teams: item.teams, people: item.people, relations: item.relations,
    sceneRenderer: root.sceneRenderer || item.projectSettings?.sceneRenderer,
    cityLandscape: root.cityLandscape || item.projectSettings?.cityLandscape,
    cityArchitecture: root.cityArchitecture || item.projectSettings?.cityArchitecture,
  };
}

export function coverKind(project, category) {
  if (category === "families") return "house";
  if (category === "teams") return "chart";
  const skin = project && sceneKind(project);
  if (skin && skin !== "hierarchy") return skin;
  return category === "organizations" ? "building" : "city";
}
