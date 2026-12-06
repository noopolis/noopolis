import { finderGeometry, finderProjection, type FinderCity, type FinderGeometry, type FinderProjection } from "../layout/street-finder-geometry.ts";
import type { PlaceEntry } from "../layout/street-place-index.ts";
import { atlasElement as svg, finderSymbols } from "./street-finder-symbols.ts";
import type { ActorPose } from "./street-view-types.ts";

type Pair = [number, number];
// What the map shows: the places that match, the open one and the filter.
export interface FinderUpdate {
  matches?: readonly PlaceEntry[];
  activeId?: string | null | undefined;
  query?: string;
  type?: string;
}
export interface FinderMapOptions {
  onPick?(id: string): void;
  onPreview?(id: string | null): void;
  getAgentPosition?: (id: string) => ActorPose | null | undefined;
  getVehiclePosition?: (id: string) => ActorPose | null | undefined;
  /** Skip the initial update() when the caller immediately passes the first view via update(). */
  deferUpdate?: boolean;
}
export interface FinderMap {
  update(view?: FinderUpdate): void;
  refresh(): void;
  dispose(): void;
}

function baseMap(group: SVGElement, city: FinderCity, geometry: FinderGeometry): {
  areas: Map<string, SVGElement>; buildings: Map<string, SVGElement>; outline: SVGElement;
} {
  const [l,r,n,f] = city.bounds;
  svg("rect", {x:l,y:n,width:r-l,height:f-n,class:"atlas-land"},group);
  const path = (d: string, cls: string, parent: SVGElement = group): SVGElement | null => d ? svg("path",{d,class:cls},parent) : null;
  const details = (paint: Map<string, string>, cls: string): void => {
    const layer=svg("g",{class:cls},group);
    for (const [fill,d] of paint) svg("path",{d,fill},layer);
  };
  path(geometry.blocks,"atlas-blocks");
  const areas = new Map<string, SVGElement>(geometry.areas.flatMap(({id,path:d},i): [string, SVGElement][] => {
    const shape=path(d,"atlas-district atlas-tint-" + i%4);
    if (!shape) return [];
    shape.setAttribute("fill-rule","evenodd");
    return [[id,shape]];
  }));
  details(geometry.garden,"atlas-gardens");
  path(geometry.water,"atlas-water");
  const roads=svg("g", {class:"atlas-roads"},group);
  for (const [width,d] of geometry.roads) {
    svg("path",{d, "stroke-width":width+.28,class:"atlas-road-edge"},roads);
    svg("path",{d, "stroke-width":width,class:"atlas-road"},roads);
  }
  path(geometry.walk,"atlas-walk");
  path(geometry.crossings,"atlas-crossings");
  path(geometry.rail,"atlas-rail"); path(geometry.rail,"atlas-ties");
  const buildings = new Map<string, SVGElement>();
  for (const {id,kind,path:d} of geometry.buildings) {
    const shape=path(d,"atlas-building");
    if (!shape) continue;
    shape.dataset["building"] = id; shape.dataset["kind"] = kind;
    buildings.set(id,shape);
  }
  details(geometry.roofs,"atlas-roofwork");
  const outline=svg("path",{class:"atlas-selected-outline","fill-rule":"evenodd"},group);
  return {areas,buildings,outline};
}

function shapeFilter(shape: SVGElement, id: string | false | null | undefined, active: boolean, filtered: boolean): void {
  if (id) {
    if (shape.dataset["finderPlace"] !== id) shape.dataset["finderPlace"]=id;
  } else if (shape.dataset["finderPlace"]) delete shape.dataset["finderPlace"];
  shape.classList.toggle("is-muted",filtered && !id);
  shape.classList.toggle("is-active",active);
}

function zoomControls(parent: Element, zoom: (factor: number) => void, fit: () => void, signal: AbortSignal): Map<string, HTMLButtonElement> {
  const bar=document.createElement("div"); bar.className="atlas-controls";
  const buttons = new Map<string, HTMLButtonElement>();
  const controls: [string, string, () => void][] = [["Zoom map in","M4 9h10M9 4v10",() => zoom(1.5)],
    ["Zoom map out","M4 9h10",() => zoom(1/1.5)],
    ["Fit entire map","M3 7V3h4M11 3h4v4M15 11v4h-4M7 15H3v-4",fit]];
  for (const [name,mark,click] of controls) {
    const button=document.createElement("button"); button.type="button";
    button.setAttribute("aria-label",name); button.title=name;
    const drawing=svg("svg",{viewBox:"0 0 18 18",width:17,height:17,"aria-hidden":true},button);
    svg("path",{d:mark},drawing);
    button.addEventListener("click",click,{signal});bar.append(button);
    buttons.set(name, button);
  }
  parent.append(bar);
  return buttons;
}

export function createFinderMap(host: Element, city: FinderCity, entries: readonly PlaceEntry[],
  {onPick, onPreview, getAgentPosition, getVehiclePosition, deferUpdate}: FinderMapOptions = {}): FinderMap {
  const frame=document.createElement("div"); frame.className="finder-atlas"; host.append(frame);
  const root=svg("svg",{class:"atlas-drawing",role:"img","aria-label":"Overhead map",tabindex:0},frame);
  const ground=svg("g",{},root);
  const shapes=baseMap(ground,city,finderGeometry(city));
  const symbols=finderSymbols(svg("g",{class:"atlas-symbols"},root),getAgentPosition,getVehiclePosition);
  const north=svg("g",{class:"atlas-north","aria-hidden":true,transform:"translate(16,11)"},root);
  svg("text",{x:4,y:9,"text-anchor":"middle"},north).textContent="N";
  svg("path",{d:"M4 13 8 25 4 22 0 25Z"},north);
  const byBuilding=new Map<string, string[]>(), byId=new Map(entries.map((e): [string, PlaceEntry] => [e.id,e]));
  for (const entry of entries) if (entry.buildingId && (entry.type === "building" || entry.type === "park")) {
    if (!byBuilding.has(entry.buildingId)) byBuilding.set(entry.buildingId,[]);
    byBuilding.get(entry.buildingId)?.push(entry.id);
  }
  const bounds=city.bounds, middle: Pair=[(bounds[0]+bounds[1])/2,(bounds[2]+bounds[3])/2];
  let width=0,height=0,zoom=1,center: Pair=[...middle],projection: FinderProjection | null | undefined,activeId: string | null | undefined,query="",type="all",matches=new Set<string>(byId.keys());
  let drag: { p: Pair; center: Pair } | null | undefined, hover: string | null | undefined, moved=false;
  const pointers=new Map<number, Pair>(), abort=new AbortController(), {signal}=abort;

  function draw(): void {
    projection=finderProjection(bounds,width,height,zoom,center);
    if (!projection) return;
    ground.setAttribute("transform",`translate(${projection.ox} ${projection.oy}) scale(${projection.scale})`);
    symbols.render(entries,{matches,activeId,query,type,projection,width,height});
    root.classList.toggle("is-zoomed",zoom>1);
    disable("Zoom map in",zoom>=16);
    disable("Zoom map out",zoom<=1);
    disable("Fit entire map",zoom<=1);
  }
  const zoomButtons = new Map<string, HTMLButtonElement>();
  function disable(label: string, value: boolean): void {
    const button=zoomButtons.get(label);
    if (button) button.disabled=value;
  }
  function update(view: FinderUpdate = {}): void {
    activeId=view.activeId;
    query=view.query || ""; type=view.type || "all";
    matches=new Set((view.matches || entries).map(e=>e.id));
    const filtered=!!query || type!=="all";
    for (const [id,shape] of shapes.areas) shapeFilter(shape,matches.has(id) && id,activeId===id,filtered);
    let selectedShape=activeId ? shapes.areas.get(activeId) : undefined;
    for (const [id,shape] of shapes.buildings) {
      const target=matches.has(id) ? id : byBuilding.get(id)?.find(key => matches.has(key));
      const active=activeId===id || (!!activeId && !!byBuilding.get(id)?.includes(activeId));
      shapeFilter(shape,active && !!activeId && matches.has(activeId) ? activeId : target,active,filtered);
      if (active) selectedShape=shape;
    }
    shapes.outline.setAttribute("d",selectedShape?.getAttribute("d") || "");
    draw();
  }
  function preview(id: string | null): void {
    if (id === hover) return;
    hover=id; onPreview?.(id);
  }
  function pointerAt(event: MouseEvent): Pair {
    const r=root.getBoundingClientRect();
    return [event.clientX-r.left,event.clientY-r.top];
  }
  function clampCenter(): void {
    for (const j of [0,1] as const) {
      const a=bounds[2*j] ?? 0,b=bounds[2*j+1] ?? 0, half=(b-a)/2/zoom;
      center[j]=Math.max(a+half,Math.min(b-half,center[j]));
    }
  }
  function changeZoom(factor: number,pivot: Pair=[width/2,height/2],world?: [number, number]): void {
    if (!projection) return;
    const next=Math.max(1,Math.min(16,zoom*factor));
    if (next===zoom && !world) return;
    const point=world || projection.world(...pivot), scale=projection.scale*next/zoom;
    center=[point[0]-(pivot[0]-width/2)/scale,point[1]-(pivot[1]-height/2)/scale];
    zoom=next; clampCenter(); draw();
  }
  function fit(): void { zoom=1;center=[...middle];draw(); }
  for (const [label, button] of zoomControls(frame,changeZoom,fit,signal)) zoomButtons.set(label, button);
  root.addEventListener("wheel",e=>{
    e.preventDefault(); e.stopPropagation();
    const delta=e.deltaY*(e.deltaMode===1 ? 16 : 1);
    changeZoom(Math.exp(-Math.max(-140,Math.min(140,delta))*.0018),pointerAt(e));
  },{signal,passive:false});
  root.addEventListener("pointerdown",e=>{
    if (e.button!==0) return;
    const p=pointerAt(e);
    pointers.set(e.pointerId,p);
    if (pointers.size===1) { moved=false;drag={p,center:[...center]}; }
  },{signal});
  const separation=(a: Pair,b: Pair): number=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const midpoint=(a: Pair,b: Pair): Pair=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const placeOf=(e: Event): string | undefined => e.target instanceof Element ? e.target.closest<SVGElement>("[data-finder-place]")?.dataset["finderPlace"] : undefined;
  root.addEventListener("pointermove",e=>{
    if (!projection) return;
    const p=pointerAt(e), down=pointers.has(e.pointerId);
    if (down && pointers.size===2) {
      const old=[...pointers.values()]; pointers.set(e.pointerId,p);
      const next=[...pointers.values()],[oldA,oldB]=old,[nextA,nextB]=next;
      if (!oldA || !oldB || !nextA || !nextB) return;
      const distance=separation(oldA,oldB);
      if (distance>1) changeZoom(separation(nextA,nextB)/distance,midpoint(nextA,nextB),projection.world(...midpoint(oldA,oldB)));
      preview(null); moved=true; drag=null; return;
    }
    if (down && drag && zoom>1 && (moved || separation(p,drag.p)>3)) {
      pointers.set(e.pointerId,p);root.setPointerCapture(e.pointerId);
      moved=true; preview(null);
      center=[drag.center[0]-(p[0]-drag.p[0])/projection.scale,drag.center[1]-(p[1]-drag.p[1])/projection.scale];clampCenter();draw();return;
    }
    if (e.pointerType!=="touch" && !down) preview(placeOf(e) || null);
  },{signal});
  function release(e: PointerEvent): void {
    pointers.delete(e.pointerId);
    const [only]=[...pointers.values()];
    drag=pointers.size===1 && only ? {p:only,center:[...center]} : null;
  }
  root.addEventListener("pointerup",release,{signal});root.addEventListener("pointercancel",release,{signal});
  root.addEventListener("pointerleave",e=>{ if (!root.hasPointerCapture(e.pointerId)) release(e);preview(null); },{signal});
  root.addEventListener("click",e=>{
    const id=placeOf(e);
    if (!moved && id) onPick?.(id);
  },{signal});
  root.addEventListener("keydown",e=>{
    if (e.key==="+" || e.key==="=") changeZoom(1.5);
    else if (e.key==="-") changeZoom(1/1.5);
    else if (e.key==="Home") fit();
    else if (e.key==="Enter" && activeId) onPick?.(activeId);
    else if (e.key.startsWith("Arrow") && zoom>1 && projection) {
      const step=38/projection.scale;
      const direction: Record<string, Pair>={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
      const move=direction[e.key];
      if (!move) return;
      center=[center[0]+move[0],center[1]+move[1]];clampCenter();draw();
    } else return;
    e.preventDefault(); e.stopPropagation();
  },{signal});
  function setSize(w: number, h: number): void {
    width=w; height=h;
    if (w>0 && h>0) root.setAttribute("viewBox",`0 0 ${w} ${h}`);
  }
  function resize(w: number,h: number): void {
    if (w === width && h === height) return;
    setSize(w, h);
    draw();
  }
  const observer=new ResizeObserver(([entry])=>{ if (entry) resize(entry.contentRect.width,entry.contentRect.height); });
  observer.observe(frame);
  setSize(frame.clientWidth, frame.clientHeight);
  if (!deferUpdate) update();
  return {update,refresh:symbols.refresh,dispose() { observer.disconnect();abort.abort();frame.remove(); }};
}
