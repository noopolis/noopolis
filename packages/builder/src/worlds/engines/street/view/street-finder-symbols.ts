import { iconPaths } from "../../../../ui/index.ts";
import type { FinderProjection } from "../layout/street-finder-geometry.ts";
import type { PlaceEntry } from "../layout/street-place-index.ts";
import type { ActorPose } from "./street-view-types.ts";

// A symbol of the overhead map: its group, its name and where it sits now.
interface Symbol {
  entry: PlaceEntry;
  g: SVGElement;
  label: SVGElement;
  terminal: boolean;
  shown: boolean | undefined;
  x: number;
  y: number;
}
// What one render draws: the matches, the open place, the filter and the map's projection and size.
export interface FinderView {
  matches: ReadonlySet<string>;
  activeId: string | null | undefined;
  query: string;
  type: string;
  projection: FinderProjection;
  width: number;
  height: number;
}
interface Slot { x: number; y: number; w: number; h: number }
export interface FinderSymbols {
  render(entries: readonly PlaceEntry[], view: FinderView): void;
  refresh(): void;
}

export function atlasElement(name: string, attrs: Record<string, string | number | boolean> = {}, parent?: Element): SVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  parent?.append(node);
  return node;
}

function symbol(entry: PlaceEntry): Symbol {
  const g = atlasElement("g", { "data-finder-place": entry.id, class: "atlas-symbol" });
  g.dataset["kind"] = entry.type;
  if (entry.mode) g.dataset["mode"] = entry.mode;
  const title = atlasElement("title", {}, g); title.textContent = entry.name;
  // Keep the real point and its larger pointer target concentric, including at phone sizes.
  const terminal = entry.type === "transit" && entry.terminal;
  if (terminal) {
    g.classList.add("atlas-terminal");
    atlasElement("rect", {x:-11,y:-11,width:22,height:22,rx:6}, g);
    atlasElement("path", {d:iconPaths[entry.mode === "bus" ? "bus" : "train"],transform:"translate(-8,-8) scale(.667)"}, g);
    atlasElement("circle", {r:14,fill:"transparent",stroke:"none",class:"atlas-target"},g);
  } else if (entry.type === "agent" || entry.type === "vehicle" || entry.type === "transit" || entry.type === "region") {
    atlasElement("circle", {r:entry.type === "region" ? 4.3 : 3.2}, g);
    atlasElement("circle", {r:6,fill:"transparent",stroke:"none",class:"atlas-target"},g);
  }
  const label = atlasElement("text", {class: "atlas-name", "dominant-baseline":"central"},g);
  label.textContent = entry.name;
  return { entry, g, label, terminal: !!terminal, shown: undefined, x: NaN, y: NaN };
}

const near = (a: Slot, b: Slot): boolean => a.x < b.x + b.w + 3 && a.x + a.w + 3 > b.x && a.y < b.y + b.h + 2 && a.y + a.h + 2 > b.y;

const sharedMeasures = new Map<string, number>();
let sharedRuler: CanvasRenderingContext2D | null | undefined;
function labelRuler(): CanvasRenderingContext2D {
  if (sharedRuler === undefined) sharedRuler = document.createElement("canvas").getContext("2d");
  if (!sharedRuler) throw new Error("No 2D canvas to measure the map names");
  return sharedRuler;
}

// These symbols stay at reading size as the underlying geographic geometry zooms.
// Hidden names remain available by search and in the keyboard results.
export function finderSymbols(layer: Element, getAgentPosition?: (id: string) => ActorPose | null | undefined,
  getVehiclePosition?: (id: string) => ActorPose | null | undefined): FinderSymbols {
  const items = new Map<string, Symbol>();
  const ruler = labelRuler();
  let movingSymbols: Symbol[] = [], current: { projection: FinderProjection; width: number; height: number } | undefined;
  function at(entry: PlaceEntry, projection: FinderProjection): [number, number] | null {
    if (entry.type === "agent" || entry.type === "vehicle") {
      const pose = entry.type === "vehicle" ? (entry.vehicleId === undefined ? undefined : getVehiclePosition?.(entry.vehicleId)) : getAgentPosition?.(entry.id);
      if (entry.type === "vehicle" && !pose) return null;
      if (pose?.offstage) return null;
      if (pose?.at) return projection.point(pose.at[0] ?? 0, pose.at[2] ?? 0);
    }
    return entry.x !== null && entry.z !== null && Number.isFinite(entry.x) && Number.isFinite(entry.z) ? projection.point(entry.x,entry.z) : null;
  }
  function locate(item: Symbol, projection: FinderProjection, width: number, height: number): boolean {
    const p = at(item.entry, projection);
    const shown = p && p[0] >= -6 && p[1] >= -6 && p[0] <= width+6 && p[1] <= height+6;
    if (item.shown !== !!shown) {
      item.g.style.display = shown ? "" : "none";
      item.shown = !!shown;
    }
    if (p && shown && (p[0] !== item.x || p[1] !== item.y)) {
      [item.x,item.y] = p;
      item.g.setAttribute("transform", `translate(${p[0]} ${p[1]})`);
    }
    return !!shown;
  }
  function widthOf(name: string, district: boolean): number {
    const key = (district ? "area/" : "place/") + name;
    let width = sharedMeasures.get(key);
    if (width === undefined) {
      ruler.font = district ? "700 14px system-ui" : "650 13px system-ui";
      width = ruler.measureText(name).width + 6 + (district ? name.length*.5 : 0);
      sharedMeasures.set(key, width);
    }
    return width;
  }
  function placeLabel(item: Symbol, active: boolean, busy: Slot[], width: number, height: number): void {
    const {entry,label,x,y,terminal} = item;
    const district = entry.type === "neighborhood" || entry.type === "region";
    const w = widthOf(entry.name, district), h = 17;
    const distance = terminal ? 16 : 9;
    const sides: [number, number][] = [[distance,-h/2],[-w-distance,-h/2],[-w/2,distance],[-w/2,-h-distance]];
    const options: [number, number][] = district ? [[-w/2,-h/2],...sides] : sides;
    let slot: Slot | undefined;
    for (const [dx,dy] of options) {
      const r = {x:x+dx,y:y+dy,w,h};
      if (r.x >= 3 && r.y >= 3 && r.x+w < width-3 && r.y+h < height-3 && !busy.some(b => near(r,b))) {
        slot = r; break;
      }
    }
    if (!slot && active && w < width-8) slot = {x: Math.max(4,Math.min(width-w-4,x-w/2)),y:Math.max(3,y-h-14),w,h};
    label.style.display = slot ? "" : "none";
    if (!slot) return;
    label.setAttribute("x",String(slot.x-x+3)); label.setAttribute("y",String(slot.y-y+h/2));
    busy.push(slot);
  }
  function render(entries: readonly PlaceEntry[], { matches, activeId, query, type, projection, width, height }: FinderView): void {
    current = { projection, width, height };
    const browsing = (!type || type === "all") && !query;
    const desired: Symbol[] = [], visible = new Set<string>();
    for (const entry of entries) {
      const active = entry.id === activeId;
      const main = entry.type === "transit" && entry.terminal;
      if (!active && (!matches.has(entry.id) || !(main || entry.type === "neighborhood" || entry.type === "region" ||
          (!browsing && (entry.type === "transit" || entry.type === "agent" || entry.type === "vehicle"))))) continue;
      if (!items.has(entry.id)) items.set(entry.id,symbol(entry));
      const item = items.get(entry.id) ?? symbol(entry);
      if (!item.g.parentNode) layer.append(item.g);
      item.g.classList.toggle("is-active",active);
      visible.add(entry.id);
      if (locate(item,projection,width,height)) desired.push(item);
    }
    for (const [id,item] of items) if (!visible.has(id) && item.g.parentNode) item.g.remove();
    movingSymbols = [...visible].flatMap(id => items.get(id) ?? []).filter(item => item.entry.type === "agent" || item.entry.type === "vehicle");
    const priority = (item: Symbol): number => item.entry.id === activeId ? 0 : item.terminal ? 1 :
      item.entry.type === "region" || item.entry.type === "neighborhood" ? 2 : 3;
    desired.sort((a,b) => priority(a)-priority(b));
    const busy = desired.filter(i => i.terminal).map(i => ({x:i.x-11,y:i.y-11,w:22,h:22}));
    for (const item of desired) {
      const active = item.entry.id === activeId;
      if (priority(item) <= 2 || (!browsing && matches.size <= 8)) placeLabel(item,active,busy,width,height);
      else item.label.style.display="none";
    }
    // Terminals and active pins retain precedence when two platform stops coincide.
    for (const item of desired.filter(i => i.terminal)) {
      const next = item.g.nextSibling;
      if (next && !(next instanceof Element && next.classList.contains("atlas-terminal"))) layer.append(item.g);
    }
    const active = activeId ? items.get(activeId) : undefined;
    if (active?.g.parentNode && active.g.nextSibling) layer.append(active.g);
  }
  function refresh(): void {
    if (!current) return;
    const {projection,width,height} = current;
    for (const item of movingSymbols) locate(item,projection,width,height);
  }
  return { render, refresh };
}
