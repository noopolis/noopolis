// The stones of the Colosseum that near eyes see as they were carved: what is cut to rule is made here, what was carved comes
// from the file beside it (stones/, blender/build_colosseum_stones.py). Fetched once somebody comes near the building.
import { loadColosseumStones } from "#colosseum-stones";
import { CarvedStones, openStonePack, type CarvedModel } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { ColosseumSite } from "../layout/colosseum-plan.ts";
import { CUTTINGS, slopeBeside, stonePlaces, type StoneName } from "../layout/colosseum-stones.ts";
import { columnStone } from "./colosseum-column-stone.ts";
import { cuttingStone, gateStone, type Fine } from "./colosseum-door-stones.ts";
import { shutGateStone } from "./colosseum-shut-door.ts";

const SIZES: readonly Fine[] = [0, 1, 2];
/** Down to how many pixels of the stone's own size each fineness is drawn. */
const levels = (make: (fine: Fine) => CarvedModel["levels"][number]["arrays"], downs: readonly number[]): CarvedModel => ({ levels: SIZES.map((fine) => ({ arrays: make(fine), down: downs[fine] ?? 0 })) });

/** Every kind of stone in all its sizes, or undefined where the page has no file beside it. */
export async function colosseumStoneModels(): Promise<ReadonlyMap<StoneName, CarvedModel> | undefined> {
  const bytes = await loadColosseumStones();
  if (!bytes) return undefined;
  const carved = await openStonePack(bytes), of = (serves: string) => slopeBeside(CUTTINGS.find((door) => door.serves === serves)!);
  return new Map<StoneName, CarvedModel>([
    ["granite", levels((fine) => columnStone("granite", fine), [700, 160])], ["cipollino", levels((fine) => columnStone("cipollino", fine), [700, 160])],
    ["cutting-first", levels((fine) => cuttingStone(of("first"), fine), [420, 110])], ["cutting-second", levels((fine) => cuttingStone(of("second"), fine), [420, 110])],
    ["gate", levels(gateStone, [260, 70])], ["gate-shut", levels(shutGateStone, [260, 70])], ...(Object.entries(carved) as [StoneName, CarvedModel][]),
  ]);
}
/** All stones of the building on their places. */
export async function colosseumStones(site: ColosseumSite): Promise<CarvedStones | undefined> {
  const models = await colosseumStoneModels(), places = stonePlaces(site);
  return models && new CarvedStones([...models].map(([name, model]) => ({ model, places: places.filter((p) => p.name === name).map((p) => ({ ...p, size: p.size / CITY_UNIT })) })));
}
