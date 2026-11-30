// @ts-nocheck
import { skins } from "../contract/skins.ts";

// Cover kinds that are not skins: a household is drawn as one house on its street.
const coverEngines = { house: "street" };

// The cards and expanded previews reuse snapshots of the World drawing engines.
export function createSceneThumbnail(engines) {
  const pictures = new WeakMap();
  return function sceneThumbnail(project, kind) {
    let views = pictures.get(project.teams);
    if (!views) {
      views = new Map();
      pictures.set(project.teams, views);
    }
    const key = kind + "/" + (project.cityArchitecture || "");
    if (!views.has(key)) {
      const skin = skins.get(kind);
      const engine = engines[skin?.engine || coverEngines[kind] || "building"];
      views.set(key, engine.thumbnail(project, skin, kind).toDataURL("image/webp", .88));
    }
    return views.get(key);
  };
}
