// Gives a city's baked map the trees of its open tree register, with their kind and height (city-map-bake-trees-core.ts),
// and credits the register beside OpenStreetMap. Run it after city-trees-fetch.ts; city-map-bake.ts runs it after
// every bake of a city that names a register (docs/cities.md):
//   node --conditions=noopolis-source packages/builder/scripts/city-map-bake-trees.ts <id>
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { cityProjection, parseCityDefinition } from "@noopolis/model";
import { decodeRuns, encodeRun, treeCode, type CityMapFile } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { TREE_KINDS } from "../src/worlds/engines/street/layout/city-tree-species.ts";
import { bakeTrees, type RegisterTree } from "./city-map-bake-trees-core.ts";

function pointInRing([x, z]: readonly [number, number], ring: readonly (readonly [number, number])[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Rewrites cities/<id>/map.json with the register's trees; false when the city names no register or it is not fetched. */
export async function bakeCityTrees(id: string): Promise<boolean> {
  const folder = new URL(`../../registry/cities/${id}/`, import.meta.url);
  const city = parseCityDefinition(JSON.parse(await readFile(new URL("city.json", folder), "utf8")), id);
  const source = new URL(`../../../.local/trees/${id}/register.json`, import.meta.url);
  if (!city.map.treeRegister) return false;
  if (!existsSync(source)) throw Error(`.local/trees/${id}/ holds no register: run city-trees-fetch.ts ${id} first.`);
  const register = JSON.parse(await readFile(source, "utf8")) as RegisterTree[];
  const target = new URL("map.json", folder), file = JSON.parse(await readFile(target, "utf8")) as CityMapFile;
  const outline = decodeRuns(file.outline)[0] ?? [];
  const baked = bakeTrees(register, decodeRuns(file.trees)[0] ?? [], cityProjection(city.map.origin).project, (p) => pointInRing(p, outline));
  file.trees = [];
  encodeRun(baked.trees, file.trees);
  file.treeSpecies = { names: [...TREE_KINDS], kind: treeCode(baked.kind), height: treeCode(baked.height) };
  const credit = city.map.treeRegister.attribution;
  if (!file.attribution.includes(credit)) file.attribution += "; " + credit;
  await writeFile(target, JSON.stringify(file) + "\n");
  const share = (n: number): string => (100 * n / baked.trees.length).toFixed(1) + "%";
  console.log(`trees ${baked.trees.length}: ${baked.register} from the register, ${baked.mapped} mapped only; ` +
    Object.entries(baked.counts).filter(([, n]) => n).map(([k, n]) => `${k} ${n} (${share(n)})`).join(", "));
  return true;
}

if (process.argv[1]?.endsWith("city-map-bake-trees.ts")) await bakeCityTrees(process.argv[2] ?? "");
