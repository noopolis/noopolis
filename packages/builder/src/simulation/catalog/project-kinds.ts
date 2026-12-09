// The three kinds of project and how each reads in lists, apart from the catalog's templates so lists stay light.
import type { Society } from "@noopolis/model";
import type { IconName } from "../../ui/index.ts";

export type ProjectKind = "society" | "organization" | "team";
export const projectKinds: Record<ProjectKind, { name: string; icon: IconName }> = {
  society: { name: "Society", icon: "globe" },
  organization: { name: "Organization", icon: "org" },
  team: { name: "Team", icon: "people" },
};
export const isProjectKind = (type: string | null | undefined): type is ProjectKind => !!type && Object.hasOwn(projectKinds, type);
export const kindOfProject = (s: Society): string => s.projectType || "society";
// The name and icon of a project's kind; an unknown kind reads as a society.
export function projectKindOf(s: Society): { name: string; icon: IconName } {
  const type = kindOfProject(s);
  return projectKinds[isProjectKind(type) ? type : "society"];
}
