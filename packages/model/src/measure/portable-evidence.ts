import { cardboardSupply, DRAWING_PAPER, LAPTOP_LABEL } from "../bundles/home-equipment.ts";
import { householdSurfaceArea } from "../bundles/place-setup.ts";
import type { BehaviorTrace, PortableItem, TaskEvent, TransferEvent } from "./behavior-types.ts";

const string = (x: unknown) => typeof x === "string" ? x : "";

export function readPortableStock(raw: unknown): PortableItem[] {
  if (!Array.isArray(raw)) return [{ id: "", item: "", place: "", spot: "", owner: "" }];
  return (raw as unknown[]).map(row => {
    const data = row && typeof row === "object" ? row as Record<string, unknown> : {};
    return { id: string(data.id), item: string(data.item), place: string(data.place), spot: string(data.spot), owner: string(data.owner) };
  });
}

type Event = TransferEvent | TaskEvent;
type Step = Pick<Event, "clock" | "agent" | "place" | "seq" | "t" | "kind">;
type Problem = Pick<Step, "clock" | "agent" | "place"> & { summary: string };
type Usage = { start: TaskEvent; tool: string; lost: boolean };
type Tool = PortableItem & { steps: Step[]; deposit: string };
const surfaces = new Set(["desk", "table", "sewing table"]);
function material(label: string): RegExp | undefined {
  if (/^(?:draw|sketch) pencils$/.test(label)) return /\b(?:pencils?|crayons?)\b/i;
  if (label === "read book" || label === "read sofa") return /\b(?:book|novel|paperback)\b/i;
  if (label === "cut cardboard table") return /\bscissors\b/i;
  return undefined;
}

function inReach(tool: Tool, task: TaskEvent, supply = false) {
  return tool.owner === task.agent || (!tool.owner && task.place === tool.place && surfaces.has(tool.spot)
    && householdSurfaceArea(tool.spot) === (task.zone ?? task.room) && (supply || task.label !== "cut cardboard table"));
}

/** Follow physical copies from the declared initial stock. Offers alone never change possession.
 * Older logs without a stock declaration cannot establish that a named tool ever existed. */
export function portableEvidence(trace: BehaviorTrace) {
  const tracked = new Map<string, Tool>(), errors: Problem[] = [];
  const choices: { clock: string; t: number; earlier: number; agent: string; place: string; item: string;
    at: string; selected: string; local: boolean; alternatives: string[] }[] = [];
  let checked = 0;
  for (const original of trace.portableStock ?? []) {
    if (!original.id || !original.item || !!original.place === !!original.owner || tracked.has(original.id)) {
      errors.push({ agent: original.owner, place: original.place, clock: trace.startClock, summary: "invalid or duplicate initial tool " + original.id });
      continue;
    }
    tracked.set(original.id, { ...original, deposit: "", steps: [] });
  }
  const cutting = (trace.tasks ?? []).filter(t => t.kind === "start" && t.label === "cut cardboard table");
  const supplies = cutting.map(t => ({ agent: t.agent, t: t.t, clock: t.clock, taskId: t.taskId, materialId: t.materialId ?? null,
    recorded: !!t.materialId && !!trace.portableStock }));
  const equipment = (labels: readonly string[]) => (trace.tasks ?? []).filter(t => t.kind === "start" && labels.includes(t.label))
    .map(t => ({ agent: t.agent, t: t.t, clock: t.clock, place: t.place, taskId: t.taskId, toolId: t.toolId ?? null,
      recorded: !!t.toolId && !!trace.portableStock }));
  const devices = equipment(["use laptop desk"]), books = equipment(["read book", "read sofa"]);
  const result = () => ({ supplies, devices, books, recorded: !!trace.portableStock, tools: [...tracked.values()], checked, errors, choices });
  if (!trace.portableStock) {
    const modern = trace.tasks?.find(e => e.toolId || e.materialId) ?? trace.transfers?.find(e => /^(?:entry|placed)\//.test(e.itemId ?? ""));
    if (modern) errors.push({ clock: modern.clock, agent: modern.agent, place: modern.place, summary: "tool evidence without opening stock" });
    return result();
  }
  const events: Event[] = [...trace.transfers ?? [], ...trace.tasks ?? []].sort((a, b) => a.seq - b.seq);
  const working = new Map<string, Usage>(), materials = new Map<string, Usage>();
  const supplyOf = (label: string) => label === "cut cardboard table" ? cardboardSupply
    : /^(?:draw|sketch) pencils$/.test(label) ? (item: string) => DRAWING_PAPER.test(item) : undefined;
  const declared = (supply: (item: string) => boolean) => [...tracked.values()].some(tool => supply(tool.item));
  for (const e of events) {
    const { agent, clock, place, kind, t, seq } = e;
    const fail = (summary: string) => errors.push({ clock, agent, place, summary });
    if ("taskId" in e) {
      // The workpiece and the scissors have independent chains of custody.
      // Old records can verify the scissors but not the material being cut.
      const supply = supplyOf(e.label), cuttingNow = supply === cardboardSupply, previous = materials.get(e.taskId);
      if (kind !== "start") materials.delete(e.taskId);
      if (kind === "interrupted") { working.delete(e.taskId); continue; }
      const stocked = supply && declared(supply);
      if (previous || stocked || e.materialId && (cuttingNow || !supply)) {
        checked++;
        const stock = tracked.get(e.materialId ?? "");
        if (!supply || !stock || !supply(stock.item) || stock.id === e.toolId
          || (kind === "completed" && previous?.tool !== stock.id)) fail("missing or different material for " + e.taskId);
        else if (!inReach(stock, e, true) || previous?.lost) fail("material out of reach for " + e.taskId);
        else if (cuttingNow && kind === "start" && [...materials.values()].some(u => u.tool === stock.id && !u.lost))
          fail("material already in use for " + e.taskId);
        else {
          if (kind === "start") materials.set(e.taskId, { start: e, tool: stock.id, lost: false });
          stock.steps.push({ agent, clock, place, kind, t, seq });
        }
      }
      const usage = working.get(e.taskId);
      const id = kind === "start" ? e.toolId : usage?.tool;
      // Historical inventories could include a placed laptop but omit
      // personally held ones. Never infer an empty home from those logs.
      const computing = e.label === "use laptop desk";
      // Early recordings of sofa reading did not name the book at all.
      const sofa = e.label === "read sofa";
      if (sofa && !trace.sofaBooks && !id && !e.toolId) continue;
      const expected = computing && (trace.laptopStock || id) ? LAPTOP_LABEL : material(e.label);
      if (!id && !(kind === "start" && expected)) continue;
      checked++;
      const tool = tracked.get(id ?? "");
      if (!tool || ((e.toolId || computing || sofa || (trace.sofaBooks && e.label === "read book")) && e.toolId !== id) || !expected?.test(tool.item)) {
        fail("missing or different tool for " + e.taskId);
        continue;
      }
      if (computing && kind === "start" && [...working.values()].some(u => u.tool === tool.id && !u.lost))
        fail("laptop already in use for " + e.taskId);
      if (kind === "start") working.set(e.taskId, { start: e, tool: tool.id, lost: false });
      else working.delete(e.taskId);
      if (!inReach(tool, e) || usage?.lost) {
        fail(tool.item + " out of reach for " + e.taskId);
        continue;
      }
      tool.steps.push({ agent, clock, place, kind, t, seq });
      continue;
    }
    const id = e.itemId || e.openingItem || "";
    if (!tracked.has(id) && !e.openingItem && !/^(?:entry|placed)\//.test(id)
      && !(trace.laptopStock && LAPTOP_LABEL.test(e.item))) continue;
    checked++;
    const tool = tracked.get(id);
    if (!tool || e.itemId !== id || (e.openingItem && id !== e.openingItem) || e.item !== tool.item || e.count !== 1) {
      fail("tool identity or count disagrees with opening stock for " + e.item);
      continue;
    }
    if (kind === "take") {
      const available = e.from ? tool.owner === e.from && e.from !== agent
        : !tool.owner && tool.place === place && tool.spot === e.spot && (e.openingItem ? !tool.deposit : !!e.transferId && e.transferId === tool.deposit);
      if (!available) { fail(e.item + " taken from the wrong person or surface"); continue; }
      // A valid ledger can still select the wrong copy. Restrict the comparison
      // to identified tools of the same label on surfaces in the same room.
      const result = !e.from && trace.action.find(a => a.agent === agent && a.t === t && (a.seq ?? 0) > seq && a.outcomeSource);
      const at = result && result.ok && result.place === place && result.verb === "take" && result.pickupPosition;
      const room = at && householdSurfaceArea(at);
      if (at && room && room === householdSurfaceArea(tool.spot)) {
        const options = [...tracked.values()].filter(o => !o.owner && o.place === place && o.item === e.item && householdSurfaceArea(o.spot) === room);
        const local = options.find(o => o.spot === at);
        const alternatives = [...new Set(options.map(o => o.spot))].filter(spot => spot !== tool.spot);
        if (local && alternatives.length) choices.push({ agent, clock, t, place, item: tool.item, at,
          earlier: local.steps.at(-1)?.t ?? t, selected: tool.spot, local: tool.spot === at, alternatives });
      }
      Object.assign(tool, { owner: agent, place: "", spot: "", deposit: "" });
    } else {
      if (agent !== tool.owner) { fail(e.item + " offered or left by a non-holder"); continue; }
      if (kind === "leave-item") Object.assign(tool, { owner: "", place, spot: e.spot, deposit: e.transferId });
    }
    for (const usage of materials.values()) {
      if (usage.tool === tool.id && !inReach(tool, usage.start, true)) usage.lost = true;
    }
    for (const usage of working.values()) {
      if (usage.tool === tool.id && !inReach(tool, usage.start)) {
        if (!usage.lost && usage.start.label === "use laptop desk") fail("laptop moved during " + usage.start.taskId);
        usage.lost = true;
      }
    }
    tool.steps.push({ agent, clock, place, kind, t, seq });
  }
  return result();
}
