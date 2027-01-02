import type { AgentMindSpec } from "./society-bodies.ts";
// What somebody does at the own post between two tasks. Every act needs a thing that is there: in the own hands, on a sign
// of this place, or the till or shelf where this person stands. Without one, looking and sitting is all there is.
interface Thing { label: string; kind: string; count: number }
const uses: readonly [thing: RegExp, act: (word: string) => string][] = [
  [/\b(?:call )?log(?:book)?\b/i, w => "go through the " + w], [/\bsupply (?:locker|cabinet|shelf)\b/i, w => "check the " + w], [/\b(?:pocketbook|handbook|manual)\b/i, w => "look something up in the " + w],
  [/\b(?:pulse oximeter|thermometer|stethoscope|scissors|microscope)\b/i, w => "clean the " + w], [/\b(?:papers|forms|files|folders|receipts)\b/i, w => "put the " + w + " in order"],
  [/\b(?:tools|parcels|packages|keys|cutlery|books)\b/i, w => "sort the " + w], [/\b(?:glasses|cups)\b/i, w => "polish the " + w], [/\b(?:blackboard|whiteboard)\b/i, w => "wipe the " + w],
];
/** Short names of acts. `signs` are texts that can be read from here, `shop` says that goods are sold here. */
export function postActs(items: readonly Thing[], signs: readonly string[], spot: string, shop: boolean): string[] {
  const here = !shop ? [] : /checkout|till|counter/i.test(spot) ? ["count the change", "wipe the till"] : ["straighten the shelf", "turn the labels to the front"];
  const words = [...items.filter(i => i.kind === "tool").map(i => i.label), ...signs];
  const found = uses.flatMap(([thing, act]) => { const w = words.map(text => thing.exec(text)?.[0]).find(Boolean); return w ? [act(w.toLowerCase())] : []; });
  const goods = items.find(i => i.kind === "goods" && i.count >= 5);
  return [...new Set([...here, ...found, ...(goods ? ["count the " + goods.label] : []), "look towards the door"])];
}

const trades: readonly [RegExp, readonly string[]][] = [
  [/nurse|doctor|paramedic|medic|clinic|pharmac|care/i, ["check the supplies", "fill in the log", "wipe the instruments", "lay out fresh gloves"]],
  [/teacher|school|librar/i, ["put the books in order", "look through the notes", "wipe the board"]],
  [/cook|chef|baker|waiter|barista|bar\b|caf[eé]|restaurant/i, ["polish the glasses", "wipe the counter", "sort the cutlery"]],
  [/mechanic|carpenter|repair|workshop|builder|tailor|seamstress/i, ["sort the tools", "sweep up around the bench", "look over the last job"]],
  [/driver|courier|delivery/i, ["check the route", "wipe the windscreen", "sort the parcels"]],
  [/guard|security|porter|reception|concierge/i, ["look over the entrance", "read the visitors' list", "sort the keys"]],
];
const office = ["put the papers in order", "go through the list again", "sharpen a pencil"];
/** Before rule 43 the trade named the acts, with or without the things for them. Only for older recordings. */
export function tradeActs(spec: Pick<AgentMindSpec, "role" | "items">, spot: string, shop: boolean): string[] {
  const trade = trades.find(([re]) => re.test(spec.role ?? ""))?.[1];
  const mine = shop ? /checkout|till|counter/i.test(spot) ? ["count the change", "stack the bags", "wipe the till"] : ["straighten the shelf", "turn the labels to the front", "check the dates"] : trade ?? office;
  const goods = (spec.items ?? []).find(i => i.kind === "goods" && i.count >= 5);
  return [...mine, ...(goods ? ["count the " + goods.label] : []), "look towards the door"];
}
