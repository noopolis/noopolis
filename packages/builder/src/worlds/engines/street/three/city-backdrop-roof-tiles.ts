import type { TileLevel, TileSource } from "../../../shared/three/index.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { GROUND_TILE, HOUSE_TILE, type BackdropIndex } from "./city-backdrop-index.ts";

export interface OpeningRoofTiles {
  addRoofs(buildings: readonly MapBuilding[], drawn: () => void): void;
  readonly blockRoofVersions: ReadonlyMap<number, TileVersion>;
  keepBlockRoofs(versions: ReadonlyMap<number, TileVersion>): void;
}

interface TileVersion {
  base?: unknown;
  stamp?: object;
  callbacks?: Set<() => void>;
}

/** A survey section changes only the block and house tiles that hold its roofs. */
export function openingRoofTiles(tiles: TileSource, index: Pick<BackdropIndex, "key" | "keyAt">, levels: TileLevel[]): OpeningRoofTiles {
  const block = new Map<number, TileVersion>(), house = new Map<number, TileVersion>();
  const originalGeneration = tiles.generation?.bind(tiles);
  let generation = 0, lastBase = originalGeneration?.() ?? 0;
  tiles.generation = () => {
    const next = originalGeneration?.() ?? 0;
    if (next !== lastBase) { lastBase = next; generation++; }
    return generation;
  };

  function trackLevel(level: number, size: number, versions: Map<number, TileVersion>): void {
    const original = levels[level]!;
    levels[level] = { ...original, drawnFrom(column, row) {
      const base = original.drawnFrom?.(column, row), local = versions.get(index.keyAt(size, column, row));
      if (!local) return base;
      if (!local.stamp || local.base !== base) {
        local.base = base;
        local.stamp = {};
      }
      return local.stamp;
    } };
  }
  trackLevel(1, GROUND_TILE, block);
  trackLevel(2, HOUSE_TILE, house);

  tiles.onTileDrawn = (level, column, row) => {
    const versions = level === 1 ? block : level === 2 ? house : undefined;
    const size = level === 1 ? GROUND_TILE : HOUSE_TILE;
    const local = versions?.get(index.keyAt(size, column, row));
    const callbacks = local?.callbacks;
    if (!local || !callbacks) return;
    delete local.callbacks;
    for (const callback of callbacks) callback();
  };

  return {
    blockRoofVersions: block,
    keepBlockRoofs(versions) {
      for (const [key, version] of versions) {
        const { base, stamp } = version;
        block.set(key, stamp ? { base, stamp } : {});
      }
    },
    addRoofs(buildings, drawn) {
      const targets = [
        { versions: block, keys: new Set(buildings.map(({ centre }) => index.key(GROUND_TILE, centre))) },
        { versions: house, keys: new Set(buildings.map(({ centre }) => index.key(HOUSE_TILE, centre))) },
      ];
      let reported = false;
      const report = (): void => {
        if (reported) return;
        reported = true;
        drawn();
      };
      for (const { versions, keys } of targets) for (const key of keys) {
        const previous = versions.get(key);
        const callbacks = previous?.callbacks ?? new Set();
        callbacks.add(report);
        versions.set(key, { callbacks });
      }
      if (buildings.length) generation++;
    },
  };
}
