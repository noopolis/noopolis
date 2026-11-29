// Activity records are editor-owned trip edits. An actor who is removed from the
// project can take no further part in an escort or park outing.
export function pruneWorldActivities(project) {
  const state = project.worldActivities;
  if (state?.version !== 1 || !state.agents) return project;
  const ids = new Set(project.people.map(person => person.id));
  if (Object.keys(state.agents).every(id => ids.has(id))) return project;
  const agents = Object.fromEntries(Object.entries(state.agents).filter(([id]) => ids.has(id)));
  return { ...project, worldActivities: { ...state, agents } };
}
