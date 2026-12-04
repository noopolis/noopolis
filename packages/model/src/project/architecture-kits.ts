import type { GraphNode, Society } from "./schema.ts";

export const architectureKits: Record<string, string> = {
  modern: "Contemporary",
  roman: "Roman",
  amsterdam: "Amsterdam",
  berlin: "Berlin",
};

export function sceneArchitecture(
  project: Society, node: GraphNode = project, groups = new Map<string | null | undefined, GraphNode>(project.teams.map(group => [group.id, group])),
): string {
  const lineage: GraphNode[] = [];
  for (let group: GraphNode | undefined = node; group && group !== project && group.id !== project.rootGroupId; group = groups.get(group.parentId as string | null | undefined))
    lineage.push(group);
  lineage.push(project);
  const root = groups.get(project.rootGroupId);
  if (root) lineage.push(root);
  const chosen = lineage.find(group => group.cityArchitecture);
  if (chosen?.cityArchitecture) return chosen.cityArchitecture;
  if (lineage.some(group => (group.worldLayout ?? group.sceneRenderer) === "amsterdam")) return "amsterdam";
  return lineage.some(group => (group.worldLayout ?? group.sceneRenderer) === "roman-empire") ? "roman" : "modern";
}
