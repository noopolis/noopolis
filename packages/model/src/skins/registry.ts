// The exported project checks bundle this module's runtime code (scripts/build-project-checks.ts),
// so type changes here must not change the emitted JavaScript.
import type { Society, Team } from "../project/schema.ts";

export interface SkinCamera { yaw: number; tilt: number; orthographic?: boolean }

// One skin: how it matches a project, the engine that draws it, its camera and its picker entry.
export interface RendererDefinition {
  id: string;
  engine: string;
  // Truthy when the skin draws this project.
  matches: (project: Society, root: Team | undefined) => unknown;
  matchesGroup?: (group: Team) => boolean;
  camera: (project: Society) => SkinCamera;
  keepsRoot: (group: Team) => boolean;
  embeds?: readonly string[];
  architecture?: boolean;
  name: string;
  previewTemplate: string;
  tab: string;
  icon: string;
  description: string;
}

export interface RendererRegistry {
  all: readonly RendererDefinition[];
  resolve: (project: Society | null | undefined) => RendererDefinition;
  forGroup: (group: Team) => RendererDefinition | undefined;
  get: (id: string | null | undefined) => RendererDefinition | undefined;
  bind: <Mount>(engines: Record<string, Mount>) => (project: Society | null | undefined) => (RendererDefinition & { mount: Mount }) | undefined;
}

// The editor, exporter and Node tests can select a skin without loading a drawing engine.
export function createRendererRegistry(definitions: RendererDefinition[], fallbackId: string): RendererRegistry {
  const byId = new Map<string | null | undefined, RendererDefinition>();
  for (const definition of definitions) {
    const { id, engine, matches } = definition;
    if (!id || !engine || typeof matches !== "function" || byId.has(id))
      throw Error("Invalid or duplicate world renderer: " + id);
    byId.set(id, Object.freeze({ ...definition }));
  }
  const fallback = byId.get(fallbackId) as RendererDefinition;
  if (!fallback) throw Error("Missing fallback renderer: " + fallbackId);
  const all = Object.freeze([...byId.values()]);
  function resolve(project: Society | null | undefined): RendererDefinition {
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
