import { CANVAS_LIMIT, teamFields, teamSnapshot, useSnapshot, validateSociety } from "./model.js";
import { bounds, buildScene } from "./layout.js";

const gap = 96;

export function captureTemplate(s, node, templateId) {
  const scene = buildScene(s);
  let source = s,
    root = node;
  if (node.id === s.id) {
    root = { ...teamFields(s.id, s.name, null, "gold"), groupType: "Organization", description: s.description };
    source = {
      ...s,
      id: "",
      teams: [root, ...s.teams.map((t) => (t.parentId ? t : { ...t, parentId: root.id }))],
      people: s.people.map((p) => (p.teamIds.length ? p : { ...p, teamIds: [root.id] })),
    };
  }
  const snapshot = teamSnapshot(source, root, templateId);
  snapshot.source = s.id + "/" + root.id;
  const extent = bounds(scene);
  const boxes = snapshot.teams.map((t) => scene.byId.get(t.id) || { x: extent.x, y: extent.y - 175 });
  const left = Math.min(...boxes.map((v) => v.x)),
    top = Math.min(...boxes.map((v) => v.y));
  snapshot.teams.forEach((t, i) => {
    t.position = { x: boxes[i].x - left, y: boxes[i].y - top };
  });
  return snapshot;
}

function origin(scene, local, root, parent, at) {
  if (at) return { x: at.x - root.x, y: at.y - root.y };
  if (!scene.frames.length) return { x: -local.x, y: -local.y };
  const used = bounds(scene),
    group = scene.byId.get(parent);
  if (group) {
    const x = group.x + group.w + gap,
      y = group.y;
    const clear = scene.frames.every(
      (f) => f.x + f.w + 12 <= x || x + local.w + 12 <= f.x || f.y + f.h + 12 <= y || y + local.h + 12 <= f.y,
    );
    if (clear) return { x: x - local.x, y: y - local.y };
  }
  const right = used.x + used.w + gap;
  const left = used.x - gap - local.w;
  const x = (right + local.w > CANVAS_LIMIT && left >= -CANVAS_LIMIT ? left : right) - local.x;
  return { x, y: used.y - local.y };
}

export function placeTemplate(s, template, parent = null, point = null) {
  if (!template) throw new Error("Choose a preset from your library.");
  if (parent && !s.teams.some((t) => t.id === parent)) throw new Error("Choose a group in this society.");
  const layout = buildScene({ ...template, id: "" });
  const root = layout.byId.get(template.root);
  if (!root?.node) throw new Error("This preset is missing its root group.");
  const offset = origin(buildScene(s), bounds(layout), root, parent, point);
  for (const axis of ["x", "y"]) {
    const values = layout.frames.map((f) => f[axis]);
    const low = -CANVAS_LIMIT - Math.min(...values),
      high = CANVAS_LIMIT - Math.max(...values);
    if (low > high || !Number.isFinite(offset[axis])) throw new Error("This preset cannot fit at that canvas position.");
    offset[axis] = Math.max(low, Math.min(high, offset[axis]));
  }
  const teams = template.teams.map((t) => {
    const { x, y } = layout.byId.get(t.id);
    return { ...t, position: { x: Math.round(x + offset.x), y: Math.round(y + offset.y) } };
  });
  const next = { ...s, teams: [...s.teams], people: [...s.people], relations: [...s.relations] };
  const id = useSnapshot(next, { ...template, teams }, parent);
  validateSociety(next);
  Object.assign(s, { teams: next.teams, people: next.people, relations: next.relations });
  return id;
}
