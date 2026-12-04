// The exported project checks bundle this module's runtime code (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import type { EngineId } from "../registry/entries.ts";
import type { Society, Team } from "../project/schema.ts";

export interface SkinCamera { yaw: number; tilt: number; orthographic?: boolean }

// What the code must know about one skin: the engine that draws it, its camera and which groups it keeps.
// Everything a costume says (names, art set, vocabulary, transport dressing) is a registry skin entry.
export interface SkinRule {
  id: string;
  engine: EngineId;
  matchesGroup?: (group: Team) => boolean;
  camera: (project: Society) => SkinCamera;
  keepsRoot: (group: Team) => boolean;
  // The skin's art set, the only look axis; its registry entry repeats it.
  artSet: string;
  embeds?: readonly string[];
}

export interface RendererRegistry<Definition extends SkinRule = SkinRule> {
  all: readonly Definition[];
  resolve: (project: Society | null | undefined) => Definition;
  forGroup: (group: Team) => Definition | undefined;
  get: (id: string | null | undefined) => Definition | undefined;
  bind: <Mount>(engines: Record<string, Mount>) => (project: Society | null | undefined) => (Definition & { mount: Mount }) | undefined;
}

// The skin a project that names none is drawn in, from its declared project type.
export type SkinDefault = (project: Society) => string;

// The editor, exporter and Node tests can select a skin without loading a drawing engine.
export function createRendererRegistry<Definition extends SkinRule>(
  definitions: readonly Definition[], fallbackId: string, byDefault: SkinDefault,
): RendererRegistry<Definition> {
  const byId = new Map<string | null | undefined, Definition>();
  for (const definition of definitions) {
    const { id, engine } = definition;
    if (!id || !engine || byId.has(id)) throw Error("Invalid or duplicate world renderer: " + id);
    byId.set(id, Object.freeze({ ...definition }));
  }
  const fallback = byId.get(fallbackId);
  if (!fallback) throw Error("Missing fallback renderer: " + fallbackId);
  const all = Object.freeze([...byId.values()]);
  const resolve = (project: Society | null | undefined): Definition => {
    if (!project) return fallback;
    const root = project.teams.find((team) => team.id === project.rootGroupId);
    return byId.get(project.sceneRenderer) || byId.get(root?.sceneRenderer) || byId.get(byDefault(project)) || fallback;
  };
  return Object.freeze({
    all,
    resolve,
    forGroup: (group: Team) => all.find((renderer) => renderer.matchesGroup?.(group)),
    get: (id: string | null | undefined) => byId.get(id),
    bind<Mount>(engines: Record<string, Mount>) {
      const mounted = new Map(
        all.map((renderer) => {
          const mount = engines[renderer.engine];
          if (typeof mount !== "function") throw Error("Missing drawing engine for " + renderer.id);
          return [renderer.id, { ...renderer, mount }];
        }),
      );
      return (project: Society | null | undefined) => mounted.get(resolve(project).id);
    },
  });
}
