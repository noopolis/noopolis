// Works out what settling the baked Amsterdam map's buildings changes (amsterdam-map-settle.ts) and keeps it beside the
// map, src/worlds/engines/street/layout/amsterdam-map-settled.json, so decoding applies it instead of settling them on
// every page and worker. amsterdam-map-bake.ts runs it after writing the map; run it alone after changing how the map
// settles:
//   node --conditions=noopolis-source packages/builder/scripts/amsterdam-map-settle.ts
import { writeFile } from "node:fs/promises";
import { amsterdamMapSettlement } from "../src/worlds/engines/street/layout/amsterdam-map-settled-bake.ts";

const target = new URL("../src/worlds/engines/street/layout/amsterdam-map-settled.json", import.meta.url);
const settled = amsterdamMapSettlement();
await writeFile(target, JSON.stringify(settled) + "\n");
console.log(`settled ${settled.changes.length} of ${settled.buildings} buildings`);
