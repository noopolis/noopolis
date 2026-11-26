export const architectureKits = {
  modern: "Contemporary",
  roman: "Roman",
};

export function sceneArchitecture(project, node = project) {
  const groups = new Map(project.teams.map(group => [group.id, group]));
  const lineage = [];
  for (let group = node; group && group !== project && group.id !== project.rootGroupId; group = groups.get(group.parentId))
    lineage.push(group);
  lineage.push(project);
  const root = groups.get(project.rootGroupId);
  if (root) lineage.push(root);
  const chosen = lineage.find(group => group.cityArchitecture);
  if (chosen) return chosen.cityArchitecture;
  return lineage.some(group => group.sceneRenderer === "roman-empire") ? "roman" : "modern";
}
