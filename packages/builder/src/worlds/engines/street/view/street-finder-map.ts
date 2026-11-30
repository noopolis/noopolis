// @ts-nocheck
import { finderGeometry, finderProjection } from "../layout/street-finder-geometry.ts";
import { atlasElement as svg, finderSymbols } from "./street-finder-symbols.ts";

function baseMap(group, city, geometry) {
  const [l,r,n,f] = city.bounds;
  svg("rect", {x:l,y:n,width:r-l,height:f-n,class:"atlas-land"},group);
  const path = (d,cls,parent=group) => d ? svg("path",{d,class:cls},parent) : null;
  const details = (paint, cls) => {
    const layer=svg("g",{class:cls},group);
    for (const [fill,d] of paint) svg("path",{d,fill},layer);
  };
  path(geometry.blocks,"atlas-blocks");
  const areas = new Map(geometry.areas.map(({id,path:d},i) => {
    const shape=path(d,"atlas-district atlas-tint-" + i%4);
    shape.setAttribute("fill-rule","evenodd");
    return [id,shape];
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
  const buildings = new Map();
  for (const {id,kind,path:d} of geometry.buildings) {
    const shape=path(d,"atlas-building");
    shape.dataset.building = id; shape.dataset.kind = kind;
    buildings.set(id,shape);
  }
  details(geometry.roofs,"atlas-roofwork");
  const outline=svg("path",{class:"atlas-selected-outline","fill-rule":"evenodd"},group);
  return {areas,buildings,outline};
}

function shapeFilter(shape,id,active,filtered) {
  if (id) {
    if (shape.dataset.finderPlace !== id) shape.dataset.finderPlace=id;
  } else if (shape.dataset.finderPlace) delete shape.dataset.finderPlace;
  shape.classList.toggle("is-muted",filtered && !id);
  shape.classList.toggle("is-active",active);
}

function zoomControls(parent, zoom, fit, signal) {
  const bar=document.createElement("div"); bar.className="atlas-controls";
  for (const [name,mark,click] of [["Zoom map in","M4 9h10M9 4v10",() => zoom(1.5)],
    ["Zoom map out","M4 9h10",() => zoom(1/1.5)],
    ["Fit entire map","M3 7V3h4M11 3h4v4M15 11v4h-4M7 15H3v-4",fit]]) {
    const button=document.createElement("button"); button.type="button";
    button.setAttribute("aria-label",name); button.title=name;
    const drawing=svg("svg",{viewBox:"0 0 18 18",width:17,height:17,"aria-hidden":true},button);
    svg("path",{d:mark},drawing);
    button.addEventListener("click",click,{signal});bar.append(button);
  }
  parent.append(bar);
}

export function createFinderMap(host, city, entries, {onPick, onPreview, getAgentPosition, getVehiclePosition} = {}) {
  const frame=document.createElement("div"); frame.className="finder-atlas"; host.append(frame);
  const root=svg("svg",{class:"atlas-drawing",role:"img","aria-label":"Overhead map",tabindex:0},frame);
  const ground=svg("g",{},root);
  const shapes=baseMap(ground,city,finderGeometry(city));
  const symbols=finderSymbols(svg("g",{class:"atlas-symbols"},root),getAgentPosition,getVehiclePosition);
  const north=svg("g",{class:"atlas-north","aria-hidden":true,transform:"translate(16,11)"},root);
  svg("text",{x:4,y:9,"text-anchor":"middle"},north).textContent="N";
  svg("path",{d:"M4 13 8 25 4 22 0 25Z"},north);
  const byBuilding=new Map(), byId=new Map(entries.map(e=>[e.id,e]));
  for (const entry of entries) if (entry.buildingId && (entry.type === "building" || entry.type === "park")) {
    if (!byBuilding.has(entry.buildingId)) byBuilding.set(entry.buildingId,[]);
    byBuilding.get(entry.buildingId).push(entry.id);
  }
  const bounds=city.bounds, middle=[(bounds[0]+bounds[1])/2,(bounds[2]+bounds[3])/2];
  let width=0,height=0,zoom=1,center=[...middle],projection,activeId,query="",type="all",matches=new Set(byId.keys());
  let drag, hover, moved=false;
  const pointers=new Map(), abort=new AbortController(), {signal}=abort;

  function draw() {
    projection=finderProjection(bounds,width,height,zoom,center);
    if (!projection) return;
    ground.setAttribute("transform",`translate(${projection.ox} ${projection.oy}) scale(${projection.scale})`);
    symbols.render(entries,{matches,activeId,query,type,projection,width,height});
    root.classList.toggle("is-zoomed",zoom>1);
    frame.querySelector('[aria-label="Zoom map in"]').disabled=zoom>=16;
    frame.querySelector('[aria-label="Zoom map out"]').disabled=zoom<=1;
    frame.querySelector('[aria-label="Fit entire map"]').disabled=zoom<=1;
  }
  function update(view = {}) {
    activeId=view.activeId;
    query=view.query || ""; type=view.type || "all";
    matches=new Set((view.matches || entries).map(e=>e.id));
    const filtered=!!query || type!=="all";
    for (const [id,shape] of shapes.areas) shapeFilter(shape,matches.has(id) && id,activeId===id,filtered);
    let selectedShape=shapes.areas.get(activeId);
    for (const [id,shape] of shapes.buildings) {
      const target=matches.has(id) ? id : byBuilding.get(id)?.find(key => matches.has(key));
      const active=activeId===id || byBuilding.get(id)?.includes(activeId);
      shapeFilter(shape,active && matches.has(activeId) ? activeId : target,active,filtered);
      if (active) selectedShape=shape;
    }
    shapes.outline.setAttribute("d",selectedShape?.getAttribute("d") || "");
    draw();
  }
  function preview(id) {
    if (id === hover) return;
    hover=id; onPreview?.(id);
  }
  function pointerAt(event) {
    const r=root.getBoundingClientRect();
    return [event.clientX-r.left,event.clientY-r.top];
  }
  function clampCenter() {
    for (const j of [0,1]) {
      const a=bounds[2*j],b=bounds[2*j+1], half=(b-a)/2/zoom;
      center[j]=Math.max(a+half,Math.min(b-half,center[j]));
    }
  }
  function changeZoom(factor,pivot=[width/2,height/2],world) {
    if (!projection) return;
    const next=Math.max(1,Math.min(16,zoom*factor));
    if (next===zoom && !world) return;
    const point=world || projection.world(...pivot), scale=projection.scale*next/zoom;
    center=[point[0]-(pivot[0]-width/2)/scale,point[1]-(pivot[1]-height/2)/scale];
    zoom=next; clampCenter(); draw();
  }
  function fit() { zoom=1;center=[...middle];draw(); }
  zoomControls(frame,changeZoom,fit,signal);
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
  const separation=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  root.addEventListener("pointermove",e=>{
    if (!projection) return;
    const p=pointerAt(e), down=pointers.has(e.pointerId);
    if (down && pointers.size===2) {
      const old=[...pointers.values()]; pointers.set(e.pointerId,p);
      const next=[...pointers.values()],distance=separation(...old);
      if (distance>1) changeZoom(separation(...next)/distance,midpoint(...next),projection.world(...midpoint(...old)));
      preview(null); moved=true; drag=null; return;
    }
    if (down && drag && zoom>1 && (moved || separation(p,drag.p)>3)) {
      pointers.set(e.pointerId,p);root.setPointerCapture(e.pointerId);
      moved=true; preview(null);
      center=drag.center.map((v,i)=>v-(p[i]-drag.p[i])/projection.scale);clampCenter();draw();return;
    }
    if (e.pointerType!=="touch" && !down) preview(e.target.closest("[data-finder-place]")?.dataset.finderPlace || null);
  },{signal});
  function release(e) {
    pointers.delete(e.pointerId);
    drag=pointers.size===1 ? {p:[...pointers.values()][0],center:[...center]} : null;
  }
  root.addEventListener("pointerup",release,{signal});root.addEventListener("pointercancel",release,{signal});
  root.addEventListener("pointerleave",e=>{ if (!root.hasPointerCapture(e.pointerId)) release(e);preview(null); },{signal});
  root.addEventListener("click",e=>{
    const id=e.target.closest("[data-finder-place]")?.dataset.finderPlace;
    if (!moved && id) onPick?.(id);
  },{signal});
  root.addEventListener("keydown",e=>{
    if (e.key==="+" || e.key==="=") changeZoom(1.5);
    else if (e.key==="-") changeZoom(1/1.5);
    else if (e.key==="Home") fit();
    else if (e.key==="Enter" && activeId) onPick?.(activeId);
    else if (e.key.startsWith("Arrow") && zoom>1 && projection) {
      const step=38/projection.scale;
      const direction={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];
      center=center.map((v,i)=>v+direction[i]);clampCenter();draw();
    } else return;
    e.preventDefault(); e.stopPropagation();
  },{signal});
  function resize(w,h) {
    width=w; height=h;
    if (w>0 && h>0) root.setAttribute("viewBox",`0 0 ${w} ${h}`);
    draw();
  }
  const observer=new ResizeObserver(([entry])=>resize(entry.contentRect.width,entry.contentRect.height));
  observer.observe(frame);resize(frame.clientWidth,frame.clientHeight);update();
  return {update,refresh:symbols.refresh,dispose() { observer.disconnect();abort.abort();frame.remove(); }};
}
