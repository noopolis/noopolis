import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { cityMesh } from "../../../shared/canvas2d/city-mesh.js";
import { cityCamera } from "../../../shared/canvas2d/city-painter.js";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { metropolisScene } from "./street-models.js";
import { cityHome } from "@noopolis/model";
import { createDistrictView } from "./city-district-view.js";
import { districtBoundary } from "./city-district-geometry.js";
import { streetFaceDepth } from "./street-vehicle-picking.js";

function shape() {
  return { id:"quarter",name:"I I",anchor:[-6,-1],groundY:.14,roofY:4,bounds:[-13,16,-7,7],
    labelBounds:[-13,8,-7,7],loops:[[[-13,-7],[8,-7],[8,7],[-13,7]],
      [[-2,-2],[-2,2],[2,2],[2,-2]],[[12,1],[16,1],[16,6],[12,6]]] };
}
function camera(options={}) {
  return cityCamera([-18,18,-11,11],7,{...cityHome,zoom:1,orbitPan:{x:0,y:0},...options},530,309);
}
function fence(mesh,camera,point) {
  const positions=[[-1,-1],[1,-1],[1,1],[-1,1]];
  mesh.face(positions.map(([x,y]) => point.map((v,i) =>
    v+4*camera.front[i]+4*x*camera.right[i]+4*y*camera.down[i])),"#885544");
}

test("the opening name is diagonal on the grid, follows the reader, and stays fixed above its own roof", () => {
  const district=shape(), view=createDistrictView(new Map([[district.id,district]]));
  const angles=[cityHome.yaw,cityHome.yaw+Math.PI/2,cityHome.yaw+Math.PI,cityHome.yaw+Math.PI*1.62];
  let initial, letters;
  for (const yaw of angles) for (const zoom of [1,1.3]) {
    const cam=camera({yaw,zoom}), state=view.prepare(cam), title=state.titles[0];
    const a=title.worldPoint([0,0,0]), b=title.worldPoint([1,0,0]);
    const bearing=Math.atan2(b[2]-a[2], b[0]-a[0]);
    assert.ok(Math.abs(Math.cos(bearing+yaw-(Math.PI/4+cityHome.yaw))-1) < 1e-8);
    assert.ok(title.view.right[0]>0 && title.view.front[2]>0 && title.view.down[1]<0);
    assert.deepEqual(title.at, initial ||= title.at);
    assert.equal(title.mesh, letters ||= title.mesh);
    assert.ok(title.at[1]>district.roofY);
    assert.equal(view.prepare({...cam}),state);
    const lit=view.prepare(cam,{hoverId:district.id});
    assert.equal(lit.titles,state.titles);
    for (const f of title.mesh.faces) for (const p of f.points) {
      const actual=title.project(p), expected=cam.project(title.worldPoint(p));
      assert.ok(Math.abs(actual.x-expected.x)+Math.abs(actual.y-expected.y)+Math.abs(actual.depth-expected.depth)<1e-9);
      assert.ok(Math.abs(actual.x-title.x)<=title.width/2+1e-8 && Math.abs(actual.y-title.y)<=title.height/2+1e-8);
    }
  }
  const cam=camera();
  assert.equal(view.prepare(cam,{plan:true,hoverId:district.id}).highlight.wash.faces.length>0,true);
  assert.equal(view.prepare(cam,{interior:true,hoverId:district.id}).highlight,null);
  assert.deepEqual(view.prepare(cam,{focusId:district.id}).titles,[]);
  assert.deepEqual(view.prepare(cam,{visibleIds:new Set()}).titles,[]);
});

test("a counter or word gap is pickable at its real depth, including the current cutaway", () => {
  const d=shape(), view=createDistrictView(new Map([[d.id,d]])), cam=camera(), state=view.prepare(cam);
  const title=state.titles[0], transparent=cityMesh(), solid=cityMesh();
  const gapDepth=Math.max(...title.mesh.faces.map(f =>
    streetFaceDepth({points:f.points.map(title.worldPoint)},cam,title.x,title.y)));
  assert.equal(gapDepth,-Infinity);
  assert.equal(view.pickTitle(state,title.x,title.y,transparent),d.id);
  fence(solid,cam,title.at);
  assert.equal(view.pickTitle(state,title.x,title.y,solid),null);
  assert.equal(view.pickTitle(state,title.x,title.y,solid,{first:0,end:solid.vertices.length/6,layers:[]}),d.id);
  assert.equal(view.pickTitle(state,title.x,title.y,transparent,{first:0,end:0,layers:[{mesh:solid,alpha:1}]}),null);
  const corners=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([x,y]) =>
    view.pickTitle(state,title.x+x*title.width*.499,title.y+y*title.height*.499,transparent));
  assert.ok(corners.some(id=>id===null),"slanted name does not claim the empty corner of its screen rectangle");
});

test("the hover floor preserves courtyards, separate islands and the unselected space between them", () => {
  const d=shape(), {wash,line}=districtBoundary(d);
  const top={project: p => ({x:p[0],y:p[2],depth:p[1]})};
  const covered=(mesh,x,z) => mesh.faces.some(f => streetFaceDepth(f,top,x,z)>-Infinity);
  assert.ok(covered(wash,-10,0) && covered(wash,13,4));
  assert.ok(!covered(wash,0,0) && !covered(wash,10,3));
  assert.ok(covered(line,2,0) && covered(line,-13,3) && covered(line,16,3));
  assert.ok(!covered(line,-7,1));
});

test("five Canal neighborhoods fit the desktop street view without their pitched letters colliding", () => {
  const city=metropolisScene(canalMetropolis(50)), view=createDistrictView(city.districtFootprints);
  for (const [w,h] of [[700,550],[900,550],[1050,700],[355,475]]) {
    const cam=cityCamera(city.bounds,city.height,{...cityHome,zoom:1,orbitPan:{x:0,y:0}},w,h);
    const state=view.prepare(cam), titles=state.titles;
    // A narrow phone view may drop one title rather than let letters collide.
    assert.ok(w===355 ? titles.length>=3 : titles.length===5);
    for (const title of titles) {
      assert.equal(view.pickTitle(state,title.x,title.y,city.mesh),title.id);
      for (let i=0; i<title.mesh.faces.length; i+=21) {
        const pts=title.mesh.faces[i].points, mean=pts[0].map((_,k)=>pts.reduce((sum,p)=>sum+p[k],0)/pts.length);
        const p=title.project(mean);
        assert.ok(titles.every(other => other===title || other.depthAt(p.x,p.y)===-Infinity));
      }
    }
  }
});

// This fixture uses the stock city painter and its real WebGL and software
// depth, with an opaque wall that hides an entire name from the opening angle.
function renderPilot(backend, cityMesh, cityCamera, cityPainter, createDistrictView, shape, fence) {
  const area=shape(), view=createDistrictView(new Map([[area.id,area]])), w=530,h=309;
  const canvas=document.createElement("canvas"); canvas.width=w; canvas.height=h;
  const context=canvas.getContext.bind(canvas);
  const gl=backend==="software" ? null : context("webgl",{alpha:true,antialias:true});
  if (!gl && backend!=="software") throw Error("WebGL unavailable");
  canvas.getContext=(kind,...args)=>kind==="webgl"?gl:context(kind,...args);
  const reader=document.createElement("canvas"); reader.width=w; reader.height=h;
  const pixels=reader.getContext("2d",{willReadFrequently:true});
  let puts=0, uploads=0, returned=0;
  if (gl) {
    const raw=gl.bufferData.bind(gl), release=gl.deleteBuffer.bind(gl);
    gl.bufferData=(...args)=>{uploads++; return raw(...args);};
    gl.deleteBuffer=(...args)=>{returned++; return release(...args);};
  } else {
    const ctx=context("2d"), put=ctx.putImageData.bind(ctx);
    ctx.putImageData=(...args)=>{puts++; return put(...args);};
  }
  const scene=cityMesh(); scene.ground(0,0,35,20,0,"#c5c5b5");
  const paint=cityPainter(canvas,scene);
  const camera=(yaw,plan=false)=>cityCamera([-18,18,-11,11],7,{yaw,tilt:.64,zoom:1,orbitPan:{x:0,y:0}},w,h,plan);
  function picture(cam,marks) {
    paint.draw(cam,1,null,null,undefined,null,marks);
    pixels.clearRect(0,0,w,h); pixels.drawImage(canvas,0,0);
    return pixels.getImageData(0,0,w,h).data;
  }
  const difference=(a,b) => {let n=0; for (let k=0;k<a.length;k+=4)
    if (Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2])>15) n++; return n;};
  const counts=[];
  let titleBuffers;
  for (const yaw of [-.65,2.49]) {
    const cam=camera(yaw), marks=view.prepare(cam), unmarked=picture(cam), marked=picture(cam,marks);
    let mint=0,rim=0;
    for(let i=0;i<marked.length;i+=4) if(marked[i+3]>220 && marked[i+1]>marked[i]) {
      if(marked[i]>200 && marked[i+1]>240) mint++;
      if(marked[i]+4<marked[i+1] && marked[i]<133 && marked[i+1]<155) rim++;
    }
    counts.push({mint,rim,ink:difference(marked,unmarked)});
    titleBuffers ??=uploads;
  }
  const orbitUploads=uploads-titleBuffers, cam=camera(-.65), names=view.prepare(cam);
  const alone=picture(cam,names), lit=view.prepare(cam,{hoverId:area.id});
  const underline=picture(cam,lit), active=lit.highlight.title;
  const t=active.accent.faces[0].points;
  const middle=t[0].map((_,i)=>t.reduce((sum,p)=>sum+p[i],0)/t.length), p=active.project(middle);
  let underlined=0;
  for(let y=Math.floor(p.y)-2;y<=Math.ceil(p.y)+2;y++) for(let x=Math.floor(p.x)-3;x<=Math.ceil(p.x)+3;x++) {
    const k=(y*w+x)*4;
    if(underline[k+1]>underline[k]+12 && Math.abs(underline[k+1]-alone[k+1])>20) underlined++;
  }
  const clearedUnderline=difference(picture(cam,names),alone);
  const wall=cityMesh(); wall.ground(0,0,35,20,0,"#c5c5b5"); fence(wall,cam,names.titles[0].at);
  paint.replace(wall);
  const behind=difference(picture(cam),picture(cam,names));
  paint.replace(scene);
  const plan=camera(0,true), clean=view.prepare(plan,{plan:true}), marked=view.prepare(plan,{plan:true,hoverId:area.id});
  const baseline=picture(plan,clean), hover=picture(plan,marked);
  const settledPuts=puts, settledBuffers=uploads;
  const stable=difference(hover,picture(plan,marked));
  const addedPuts=puts-settledPuts, addedBuffers=uploads-settledBuffers;
  const at=(data,x,z) => {
    const p=plan.project([x,0,z]), k=4*(Math.floor(p.y)*w+Math.floor(p.x));
    return Array.from(data.subarray(k,k+3));
  };
  const changed=(x,z) => at(hover,x,z).some((v,i)=>Math.abs(v-at(baseline,x,z)[i])>10);
  const topology=[changed(-10,0),changed(13,4),changed(0,0),changed(10,3)];
  const clear=difference(baseline,picture(plan,clean));
  const repeat=difference(hover,picture(plan,marked));
  paint.dispose();
  return { counts,underlined,clearedUnderline,behind,topology,stable,clear,repeat,orbitUploads,addedPuts,addedBuffers,returned };
}

test("WebGL and the software painter draw the same extrusions, footprints and real occlusion without a new upload on orbit", {
  skip:!process.env.NOOPOLIS_PLAYWRIGHT,
},async t => {
  const [{chromium},{build}]=await Promise.all([import(process.env.NOOPOLIS_PLAYWRIGHT),import("esbuild")]);
  const {outputFiles}=await build({stdin:{resolveDir:fileURLToPath(new URL(".",import.meta.url)),contents:
    'import {cityMesh} from "../../../shared/canvas2d/city-mesh.js"; import {cityCamera,cityPainter} from "../../../shared/canvas2d/city-painter.js";' +
    'import {createDistrictView} from "./city-district-view.js"; window.districtPilot=b=>('+
      renderPilot.toString()+')(b,cityMesh,cityCamera,cityPainter,createDistrictView,'+shape.toString()+','+fence.toString()+');'
  },bundle:true,write:false,format:"iife"});
  const browser=await chromium.launch({headless:true,channel:"chrome"}); t.onTestFinished(()=>browser.close());
  const page=await browser.newPage({offline:true});
  await page.addScriptTag({content:outputFiles[0].text});
  for(const backend of ["webgl","software"]) {
    const result=await page.evaluate(b=>window.districtPilot(b),backend);
    for(const {mint,rim,ink} of result.counts) assert.ok(mint>45 && rim>8 && ink>80,JSON.stringify(result));
    assert.ok(result.underlined>1,JSON.stringify(result));
    assert.equal(result.clearedUnderline,0);
    assert.equal(result.behind,0,backend+" opaque wall covers all glyphs");
    assert.deepEqual(result.topology,[true,true,false,false]);
    assert.deepEqual([result.clear,result.repeat,result.stable,result.orbitUploads,result.addedPuts,result.addedBuffers],[0,0,0,0,0,0]);
    if (backend==="webgl") assert.ok(result.returned>=4);
  }
});
