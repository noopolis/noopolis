// Give a project a new identity. Outdoor places in its own district follow it.
export function reidProject(project, id) {
  const previous = project.id;
  project.id = id;
  for (const spot of project.outdoorPlaces || []) if (spot.district === previous) spot.district = id;
  return project;
}
