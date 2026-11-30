import { skins } from "../contract/skins.ts";
import type { EngineId, WorldEngine } from "../contract/world-engine.ts";
import type { Society } from "@noopolis/model";

// Cover kinds that are not skins: a household is drawn as one house on its street.
const coverEngines: Readonly<Record<string, EngineId>> = { house: "street" };

export type SceneThumbnail = (project: Society, kind: string) => string;

// The cards and expanded previews reuse snapshots of the World drawing engines.
export function createSceneThumbnail(engines: Readonly<Record<EngineId, WorldEngine>>): SceneThumbnail {
  const pictures = new WeakMap<object, Map<string, string>>();
  return function sceneThumbnail(project, kind) {
    let views = pictures.get(project.teams);
    if (!views) {
      views = new Map();
      pictures.set(project.teams, views);
    }
    const key = kind + "/" + (project.cityArchitecture || "") + "/" + (project.worldLayout || "");
    let picture = views.get(key);
    if (picture === undefined) {
      const skin = skins.get(kind);
      const engine = engines[skin?.engine || coverEngines[kind] || "building"];
      picture = engine.thumbnail(project, skin, kind).toDataURL("image/webp", .88);
      views.set(key, picture);
    }
    return picture;
  };
}
