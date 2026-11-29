// The editor, exporter and Node tests can select a skin without loading a drawing engine.
export function createRendererRegistry(definitions, fallbackId) {
  const byId = new Map();
  for (const definition of definitions) {
    const { id, engine, matches } = definition;
    if (!id || !engine || typeof matches !== "function" || byId.has(id))
      throw Error("Invalid or duplicate world renderer: " + id);
    byId.set(id, Object.freeze({ ...definition }));
  }
  const fallback = byId.get(fallbackId);
  if (!fallback) throw Error("Missing fallback renderer: " + fallbackId);
  const all = Object.freeze([...byId.values()]);
  function resolve(project) {
    if (!project) return fallback;
    const root = project.teams.find((team) => team.id === project.rootGroupId);
    return (
      byId.get(project.sceneRenderer) ||
      byId.get(root?.sceneRenderer) ||
      all.find((renderer) => renderer.matches(project, root)) ||
      fallback
    );
  }
  return Object.freeze({
    all,
    resolve,
    forGroup: (group) => all.find((renderer) => renderer.matchesGroup?.(group)),
    get: (id) => byId.get(id),
    bind(engines) {
      const mounted = new Map(
        all.map((renderer) => {
          const mount = engines[renderer.engine];
          if (typeof mount !== "function") throw Error("Missing drawing engine for " + renderer.id);
          return [renderer.id, { ...renderer, mount }];
        }),
      );
      return (project) => mounted.get(resolve(project).id);
    },
  });
}
