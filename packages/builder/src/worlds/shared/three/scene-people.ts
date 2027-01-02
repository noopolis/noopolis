import type { BodyInstance } from "./scene-frame.ts";
import type { CharacterSource, PersonLayer } from "./person-glb-layer.ts";
import type { CityUniforms } from "./person-glb-light.ts";

type ScenePeople = Pick<PersonLayer, "begin" | "others" | "prepare" | "emit" | "drawn" | "dispose">;

function assets() {
  return Promise.all([import("./person-glb-layer.ts"), import("#person-characters")]);
}

let loading: ReturnType<typeof assets> | undefined;
export function preloadScenePeople(): ReturnType<typeof assets> {
  return loading ??= assets().catch((error: unknown) => { loading = undefined; throw error; });
}

// The instanced bodies already draw the person until their authored character can draw.
export function scenePeople(prepare: CharacterSource["prepare"], city: CityUniforms): ScenePeople {
  let layer: PersonLayer | undefined, waiting = false, inactive = false, offscreen = false, enteringHome = false;
  const requested = new Set<string>();
  const load = (): void => {
    if (waiting || inactive || !requested.size) return;
    waiting = true;
    void preloadScenePeople().then(([{ PersonLayer }, { loadCharacterFile }]) => {
      if (inactive) return;
      layer = new PersonLayer({ load: loadCharacterFile, prepare }, city);
      layer.begin(offscreen, enteringHome);
      for (const id of requested) layer.ready(id);
      requested.clear();
    }, () => { inactive = true; requested.clear(); });
  };
  return {
    begin(detail, entering) {
      offscreen = !!detail;
      enteringHome = !!entering;
      layer?.begin(offscreen, enteringHome);
    },
    others(items: readonly BodyInstance[]) {
      if (layer) return layer.others(items);
      if (inactive) return items;
      for (const item of items) if (item.character) requested.add(item.character.character);
      load();
      return items;
    },
    prepare: () => layer?.prepare() ?? [],
    emit(...args) { layer?.emit(...args); },
    drawn: () => layer?.drawn() ?? 0,
    dispose() { inactive = true; requested.clear(); layer?.dispose(); },
  };
}
