// Pompeii garden trees as an instanced tree-field source (shared/three/tree-field.ts), reusing the existing
// branching GLB models and distant crown cards for all 5 attested/reconstructed Campanian tree species
// (laurel, cypress, olive, pomegranate, fig). Works in both street view and open-house cutaway with zero
// duplicate foliage and cheap distant cards.
import { inFootprint } from "../../../shared/layout/index.ts";
import { TREE_FAR, trafficInstanceFloats, type TreeCell, type TreeSource } from "../../../shared/three/index.ts";
import { SLAB_TOP } from "../layout/ancient-garden-draw.ts";
import { SPECIES } from "../layout/ancient-garden-species.ts";
import type { Species } from "../layout/ancient-garden-types.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { seeded, treeColor, treeId, TREE_VARIANTS, type LeafStage } from "../layout/city-tree-plan.ts";
import { TREE_FORMS, TREE_KINDS } from "../layout/city-tree-species.ts";
import { pompeiiGardens } from "../layout/pompeii-garden-kit.ts";
import { housePoint } from "../layout/pompeii-house-kit.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { treeModel, type DrawnKind } from "./city-tree-models.ts";
import { TREE_CELL } from "./city-tree-field.ts";

const TREE_ROOM = 8;
const STAGES: readonly LeafStage[] = ["bare", "sparse", "full"];
const kinds = TREE_KINDS.filter((kind) => kind !== "unknown");
const layers = TREE_VARIANTS * 2 + 1;
const TWIG = treeColor("#5e544c");

interface ModelSpec {
  readonly kind: DrawnKind;
  readonly evergreen: boolean;
  readonly blossomMix: number;
}

/** Period-accurate GLB silhouette mapping for the five Campanian garden tree species. */
export const POMPEII_GARDEN_TREE_MODELS: Readonly<Record<string, ModelSpec>> = {
  olive: { kind: "olive", evergreen: true, blossomMix: 0 },
  cypress: { kind: "cypress", evergreen: true, blossomMix: 0 },
  fig: { kind: "ficus", evergreen: false, blossomMix: 0 },
  laurel: { kind: "ficus", evergreen: true, blossomMix: 0 },
  pomegranate: { kind: "blossom", evergreen: false, blossomMix: 0 },
};

export interface GardenTreeEntry {
  readonly houseId: string;
  readonly gardenId: string;
  readonly plantId: string;
  readonly species: Species;
  readonly modelKind: DrawnKind;
  readonly evergreen: boolean;
  readonly blossomMix: number;
  readonly variant: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly height: number;
  readonly width: number;
  readonly trunk: number;
  readonly turn: readonly [number, number];
  readonly lean: readonly [number, number];
  readonly tint: readonly [number, number, number];
  readonly density: number;
}

const packed = ([r, g, b]: readonly number[]): number =>
  Math.round(Math.max(0, Math.min(1, r!)) * 255) * 65536
  + Math.round(Math.max(0, Math.min(1, g!)) * 255) * 256
  + Math.round(Math.max(0, Math.min(1, b!)) * 255);

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const between = (r: () => number, lo: number, hi: number): number => lo + (hi - lo) * r();

/** Collects all planned garden trees across Pompeii houses in world coordinates. */
export function collectPompeiiGardenTrees(map: CityMap): GardenTreeEntry[] {
  if (map.city !== "pompeii") return [];
  const entries: GardenTreeEntry[] = [];
  for (const b of map.buildings) {
    if (b.hidden || b.outline) continue;
    const plan = pompeiiHouse(b);
    if (!plan) continue;
    for (const garden of pompeiiGardens(plan)) {
      for (const p of garden.plants) {
        if (p.cls !== "tree") continue;
        const spec = POMPEII_GARDEN_TREE_MODELS[p.species];
        if (!spec) continue;
        const [wx, wy, wz] = housePoint(plan, b.base, [p.at[0], SLAB_TOP + 0.02, p.at[1]]);
        const id = treeId(wx, wz);
        const r = seeded(id);
        const turn = r() * Math.PI * 2;
        const tilt = Math.pow(r(), 2) * (spec.kind === "cypress" ? 0.015 : 0.045);
        const towards = r() * Math.PI * 2;
        const height = Math.max(1.2, p.height) / CITY_UNIT;
        const width = Math.max(0.18, (2 * p.radius) / Math.max(1.2, p.height));
        const trunk = Math.max(0.08, Math.min(0.65, p.trunk / Math.max(1.2, p.height)));
        entries.push({
          houseId: plan.id,
          gardenId: garden.id,
          plantId: p.id,
          species: p.species,
          modelKind: spec.kind,
          evergreen: spec.evergreen,
          blossomMix: spec.blossomMix,
          variant: Math.floor(r() * TREE_VARIANTS),
          x: wx,
          y: wy,
          z: wz,
          height,
          width,
          trunk,
          turn: [Math.cos(turn), Math.sin(turn)],
          lean: [Math.cos(towards) * tilt, Math.sin(towards) * tilt],
          tint: [between(r, 0.92, 1.08), between(r, 0.93, 1.07), between(r, 0.9, 1.08)],
          density: between(r, 0.88, 1.1),
        });
      }
    }
  }
  return entries;
}

/** Map-level `map.trees` indices that fall inside a Pompeii house with planned gardens (skipped to prevent double foliage). */
export function pompeiiGardenSkipMapTrees(map: CityMap): ReadonlySet<number> {
  const skipped = new Set<number>();
  if (map.city !== "pompeii" || !map.trees.length) return skipped;
  const gardenHouses = map.buildings.filter((b) => {
    if (b.hidden || b.outline) return false;
    const plan = pompeiiHouse(b);
    return !!plan && pompeiiGardens(plan).length > 0;
  });
  for (let i = 0; i < map.trees.length; i++) {
    const pt = map.trees[i]!;
    for (const b of gardenHouses) {
      if (pt[0] < b.box[0] || pt[0] > b.box[1] || pt[1] < b.box[2] || pt[1] > b.box[3]) continue;
      if (inFootprint(pt, b.rings)) { skipped.add(i); break; }
    }
  }
  return skipped;
}

function gardenLeafStage(entry: GardenTreeEntry, day: number): LeafStage {
  if (entry.evergreen) return "full";
  const d = ((day - 1) % 365 + 365) % 365 + 1;
  if (d < 55 || d >= 340) return "bare";
  if (d < 78 || d >= 318) return "sparse";
  return "full";
}

function writeGardenTreeInstance(entry: GardenTreeEntry, day: number, out: Float32Array, at: number): LeafStage {
  const form = TREE_FORMS[entry.modelKind];
  const info = SPECIES[entry.species];
  const stage = gardenLeafStage(entry, day);
  const baseCrown = treeColor(info.crown);
  const tinted: [number, number, number] = [
    clamp01(baseCrown[0] * entry.tint[0]),
    clamp01(baseCrown[1] * entry.tint[1]),
    clamp01(baseCrown[2] * entry.tint[2]),
  ];
  const hasFlower = stage === "full" && !!info.flower;
  const blossom = hasFlower ? treeColor(info.flower!) : null;
  const leaf = blossom && entry.blossomMix > 0
    ? [
      tinted[0] + (blossom[0] - tinted[0]) * entry.blossomMix,
      tinted[1] + (blossom[1] - tinted[1]) * entry.blossomMix,
      tinted[2] + (blossom[2] - tinted[2]) * entry.blossomMix,
    ]
    : tinted;
  const bark0 = treeColor(info.trunkColour ?? form.bark[0]);
  const bark1 = [bark0[0] * 0.86, bark0[1] * 0.86, bark0[2] * 0.86];
  const base = kinds.indexOf(entry.modelKind) * layers;
  const leafColor = packed(leaf);
  out.set([
    entry.x, entry.y, entry.z, entry.height,
    entry.turn[0], entry.turn[1], entry.width,
    leaf[0]!, leaf[1]!, leaf[2]!, TREE_ROOM,
    entry.width / form.width, entry.trunk / form.trunk, form.trunk,
    entry.lean[0], entry.lean[1],
    packed(bark0.map((c, i) => c * entry.tint[i]!)),
    packed(bark1),
    blossom ? packed(blossom) : leafColor,
    packed(TWIG.map((c, i) => c * (0.9 + 0.1 * entry.tint[i]!))),
    leafColor, base + layers - 1, 0, 0,
    entry.density, base + entry.variant * 2, STAGES.indexOf(stage), 0,
  ], at);
  return stage;
}

/** Instanced TreeSource for all Pompeii garden trees, or null for non-Pompeii maps. */
export function pompeiiGardenTreeField(map: CityMap): TreeSource | null {
  const entries = collectPompeiiGardenTrees(map);
  if (!entries.length) return null;
  const count = entries.length;
  const cells: TreeCell[] = [];
  const byCell = new Map<string, number[]>();
  entries.forEach((entry, i) => {
    const key = Math.floor(entry.x / TREE_CELL) + "," + Math.floor(entry.z / TREE_CELL);
    const list = byCell.get(key);
    if (list) list.push(i);
    else byCell.set(key, [i]);
  });
  for (const trees of byCell.values()) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, floor = Infinity, ceiling = -Infinity;
    for (const i of trees) {
      const t = entries[i]!;
      const reach = t.height * (t.width * 0.6 + 0.02 + Math.hypot(t.lean[0], t.lean[1]));
      x0 = Math.min(x0, t.x - reach);
      x1 = Math.max(x1, t.x + reach);
      z0 = Math.min(z0, t.z - reach);
      z1 = Math.max(z1, t.z + reach);
      floor = Math.min(floor, t.y);
      ceiling = Math.max(ceiling, t.y + t.height);
    }
    cells.push({ box: [x0, x1, z0, z1], floor, ceiling, trees });
  }
  let day = NaN;
  let stages: Uint8Array;
  let instances: Float32Array;
  const settle = (on: number): void => {
    if (on === day) return;
    day = on;
    stages = new Uint8Array(count);
    instances = new Float32Array(count * trafficInstanceFloats);
    entries.forEach((entry, i) => {
      stages[i] = STAGES.indexOf(writeGardenTreeInstance(entry, on, instances, i * trafficInstanceFloats));
    });
  };
  return {
    cells,
    count,
    stride: trafficInstanceFloats,
    model(tree, lod, on) {
      settle(on);
      const t = entries[tree]!;
      return treeModel(t.modelKind, STAGES[stages[tree]!]!, lod === TREE_FAR ? "far" : "near", t.variant);
    },
    instances(on) {
      settle(on);
      return instances;
    },
  };
}
