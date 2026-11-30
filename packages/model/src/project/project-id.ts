import type { Society } from "./schema.ts";

// Give a project a new identity. Outdoor places in its own district follow it.
export function reidProject<Project extends Society>(project: Project, id: string): Project {
  const previous = project.id;
  project.id = id;
  for (const spot of project.outdoorPlaces || []) if (spot.district === previous) spot.district = id;
  return project;
}
