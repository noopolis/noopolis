import { findItem } from "@noopolis/model";
import type { World } from "./society-world.ts";

// The menu and the act must agree on the exact book, paper or tool being resumed.
export function workEquipment(context:ReturnType<World["propContext"]>,prop:{action:string;prop:string},thingName:string) {
  const tools = prop.action === "use laptop" ? context.laptops
    : prop.prop === "pencils" ? context.drawing : prop.action === "read" ? context.books : [];
  const tool = prop.action === "cut cardboard" ? context.shears : findItem(tools, thingName) ?? tools[0];
  const supplies = prop.action === "cut cardboard" ? context.cardboard : prop.prop === "pencils" ? context.paper : [];
  const stock = findItem(supplies, thingName) ?? supplies[0];
  return { ...(tool && { toolId: tool.id }), ...(stock && { materialId: stock.id }) };
}
