import { cardboardSupply, DRAWING_PAPER, LAPTOP_LABEL, type Item } from "@noopolis/model";
import { withinReach } from "./society-home-rooms.ts";
import type { AgentState, Left } from "./society-world-types.ts";

const laptop = (item: Item) => item.kind === "tool" && item.count > 0 && LAPTOP_LABEL.test(item.label);
const drawingTool = (item: Item) => item.kind === "tool" && item.count > 0 && /\b(?:pencils?|crayons?)\b/i.test(item.label);
const paper = (item: Item) => item.count > 0 && DRAWING_PAPER.test(item.label);
const readable = (item: Item) => item.kind === "tool" && item.count > 0 && !paper(item) && /\b(?:book|novel|paperback)\b/i.test(item.label);
const shears = (item: Item) => item.kind === "tool" && item.count > 0 && /\bscissors\b/i.test(item.label);
const cardboard = (item: Item) => item.kind === "tool" && item.count > 0 && cardboardSupply(item.label);
/** What the label on a thing makes it, for anybody who holds, sees or hears about one. */
export const portable = { laptop, drawingTool, paper, readable, shears, cardboard };
const workSurfaces = new Set(["table", "desk", "sewing table"]);

/** Opening stock is recorded once, separate from signage. Personal tools retain their initial owner. */
export function portableStock(left: readonly Left[], actors: ReadonlyMap<string, AgentState>) {
  const placed = left.flatMap(({ place, spot, openingItem, item }) => openingItem ? [{ id: openingItem, place, spot, item: item.label }] : []);
  const held = [...actors].flatMap(([owner, state]) => state.items.filter(item => drawingTool(item) || readable(item) || shears(item) || cardboard(item) || laptop(item) || (item.kind === "tool" && paper(item))).map(item =>
    ({ id: item.id, owner, item: item.label })));
  return [...placed, ...held];
}

/** Hold the set or work from a surface in reach. Seeing it on the fridge is not using it. */
export function portableTools(agent: AgentState, left: readonly Left[], place: string | undefined, zone: string | undefined,
  busy: (id: string) => boolean) {
  const atHand = [...agent.items, ...left.flatMap(entry => entry.spot && workSurfaces.has(entry.spot)
    && withinReach(entry, place, agent.spot, zone) ? [entry.item] : [])];
  const scissors = agent.items.find(shears), stock = atHand.filter(cardboard);
  const free = stock.filter(item => !busy(item.id));
  const computers = atHand.filter(laptop), laptops = computers.filter(item => !busy(item.id));
  return {
    laptops, laptopBusy: computers.length > 0 && !laptops.length,
    drawing: zone && zone !== "outside" && zone !== "bathroom" ? atHand.filter(drawingTool) : [],
    paper: atHand.filter(paper), cardboard: free, cuttingBusy: stock.length > 0 && !free.length,
    books: atHand.filter(readable), scissors: !!scissors, shears: scissors,
  };
}
