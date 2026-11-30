import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import type { CityMesh } from "../../../shared/three/city-mesh.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import type { CameraPose, SceneCamera, Vec3 } from "../../../shared/layout/scene-camera.ts";
import type { Backend } from "../../../shared/view/painter-test-support.ts";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { drawnMetropolisScene as metropolisScene } from "./street-drawing.ts";
import { cityHome } from "@noopolis/model";
import { createDistrictView } from "./city-district-view.ts";
import { districtBoundary } from "./city-district-geometry.ts";
import { streetFaceDepth } from "./street-vehicle-picking.ts";
import type { DistrictFootprint } from "../layout/street-district-footprints.ts";

interface PilotResult {
  counts: { mint: number; rim: number; ink: number }[];
  underlined: number; clearedUnderline: number; behind: number; topology: boolean[]; stable: number; clear: number;
  repeat: number; orbitUploads: number; addedPuts: number; addedBuffers: number; returned: number;
}
declare global { interface Window { districtPilot(backend: Backend): PilotResult } }

function shape(): DistrictFootprint {
  return { id:"quarter",name:"I I",anchor:[-6,-1],groundY:.14,roofY:4,bounds:[-13,16,-7,7],
    labelBounds:[-13,8,-7,7],loops:[[[-13,-7],[8,-7],[8,7],[-13,7]],
      [[-2,-2],[-2,2],[2,2],[2,-2]],[[12,1],[16,1],[16,6],[12,6]]] };
}
function camera(options: Partial<CameraPose>={}): SceneCamera {
  return cityCamera([-18,18,-11,11],7,{...cityHome,zoom:1,orbitPan:{x:0,y:0},...options},530,309);
}
function fence(mesh: CityMesh, camera: SceneCamera, point: Vec3): void {
  const positions: [number, number][]=[[-1,-1],[1,-1],[1,1],[-1,1]];
  mesh.face(positions.map(([x,y]): Vec3 => {
    const at=(i: 0|1|2) => point[i]+4*camera.front[i]+4*x*camera.right[i]+4*y*camera.down[i];
    return [at(0),at(1),at(2)];
  }),"#885544");
}
// A mesh corner is always three numbers.
const vec = (p: readonly number[]): Vec3 => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];

test("the opening name is diagonal on the grid, follows the reader, and stays fixed above its own roof", () => {
  const district=shape(), view=createDistrictView(new Map([[district.id,district]]));
  const angles=[cityHome.yaw,cityHome.yaw+Math.PI/2,cityHome.yaw+Math.PI,cityHome.yaw+Math.PI*1.62];
  let initial: Vec3 | undefined, letters: CityMesh | undefined;
  for (const yaw of angles) for (const zoom of [1,1.3]) {
    const cam=camera({yaw,zoom}), state=view.prepare(cam), title=state.titles[0];
    assert.ok(title);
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
    for (const f of title.mesh.faces) for (const corner of f.points) {
      const p=vec(corner), actual=title.project(p), expected=cam.project(title.worldPoint(p));
      assert.ok(Math.abs(actual.x-expected.x)+Math.abs(actual.y-expected.y)+Math.abs(actual.depth-expected.depth)<1e-9);
      assert.ok(Math.abs(actual.x-title.x)<=title.width/2+1e-8 && Math.abs(actual.y-title.y)<=title.height/2+1e-8);
    }
  }
  const cam=camera();
  assert.equal((view.prepare(cam,{plan:true,hoverId:district.id}).highlight?.wash.faces.length ?? 0)>0,true);
  assert.equal(view.prepare(cam,{interior:true,hoverId:district.id}).highlight,null);
  assert.deepEqual(view.prepare(cam,{focusId:district.id}).titles,[]);
  assert.deepEqual(view.prepare(cam,{visibleIds:new Set()}).titles,[]);
});

test("a counter or word gap is pickable at its real depth, including the current cutaway", () => {
  const d=shape(), view=createDistrictView(new Map([[d.id,d]])), cam=camera(), state=view.prepare(cam);
  const title=state.titles[0], transparent=cityMesh(), solid=cityMesh();
  assert.ok(title);
  const gapDepth=Math.max(...title.mesh.faces.map(f =>
    streetFaceDepth({...f,points:f.points.map(p => title.worldPoint(vec(p)))},cam,title.x,title.y)));
  assert.equal(gapDepth,-Infinity);
  assert.equal(view.pickTitle(state,title.x,title.y,transparent),d.id);
  fence(solid,cam,title.at);
  assert.equal(view.pickTitle(state,title.x,title.y,solid),null);
  assert.equal(view.pickTitle(state,title.x,title.y,solid,{first:0,end:solid.vertices.length/6,layers:[]}),d.id);
  assert.equal(view.pickTitle(state,title.x,title.y,transparent,{first:0,end:0,layers:[{mesh:solid,alpha:1}]}),null);
  const offsets: [number, number][]=[[-1,-1],[-1,1],[1,-1],[1,1]];
  const corners=offsets.map(([x,y]) =>
    view.pickTitle(state,title.x+x*title.width*.499,title.y+y*title.height*.499,transparent));
  assert.ok(corners.some(id=>id===null),"slanted name does not claim the empty corner of its screen rectangle");
});

test("the hover floor preserves courtyards, separate islands and the unselected space between them", () => {
  const d=shape(), {wash,line}=districtBoundary(d);
  const top: Pick<SceneCamera,"project">={project: p => ({x:p[0] ?? 0,y:p[2] ?? 0,depth:p[1] ?? 0})};
  const covered=(mesh: CityMesh,x: number,z: number) => mesh.faces.some(f => streetFaceDepth(f,top,x,z)>-Infinity);
  assert.ok(covered(wash,-10,0) && covered(wash,13,4));
  assert.ok(!covered(wash,0,0) && !covered(wash,10,3));
  assert.ok(covered(line,2,0) && covered(line,-13,3) && covered(line,16,3));
  assert.ok(!covered(line,-7,1));
});

test("five Canal neighborhoods fit the desktop street view without their pitched letters colliding", () => {
  const city=metropolisScene(canalMetropolis(50)), view=createDistrictView(city.districtFootprints);
  const sizes: [number, number][]=[[700,550],[900,550],[1050,700],[355,475]];
  for (const [w,h] of sizes) {
    const cam=cityCamera(city.bounds,city.height,{...cityHome,zoom:1,orbitPan:{x:0,y:0}},w,h);
    const state=view.prepare(cam), titles=state.titles;
    // A narrow phone view may drop one title rather than let letters collide.
    assert.ok(w===355 ? titles.length>=3 : titles.length===5);
    for (const title of titles) {
      assert.equal(view.pickTitle(state,title.x,title.y,city.mesh),title.id);
      for (let i=0; i<title.mesh.faces.length; i+=21) {
        const pts=title.mesh.faces[i]?.points ?? [], mean=(k: 0|1|2) => pts.reduce((sum,p)=>sum+(p[k] ?? 0),0)/pts.length;
        const p=title.project([mean(0),mean(1),mean(2)]);
        assert.ok(titles.every(other => other===title || other.depthAt(p.x,p.y)===-Infinity));
      }
    }
  }
});

// This fixture uses the scene painter and the software painter with their real
// depth, with an opaque wall that hides an entire name from the opening angle.
function renderPilot(backend: Backend, cityMesh: typeof import("../../../shared/three/city-mesh.ts").cityMesh,
  cityCamera: typeof import("../../../shared/layout/scene-camera.ts").sceneCamera,
  testPainter: typeof import("../../../shared/view/painter-test-support.ts").testPainter,
  countGl: typeof import("../../../shared/view/painter-test-support.ts").countGl,
  createDistrictView: typeof import("./city-district-view.ts").createDistrictView,
  shape: () => DistrictFootprint, fence: (mesh: CityMesh, camera: SceneCamera, point: Vec3) => void): PilotResult {
  const area=shape(), view=createDistrictView(new Map([[area.id,area]])), w=530,h=309;
  const canvas=document.createElement("canvas"); canvas.width=w; canvas.height=h;
  const reader=document.createElement("canvas"); reader.width=w; reader.height=h;
  const pixels=reader.getContext("2d",{willReadFrequently:true});
  if (!pixels) throw new Error("A 2D context is required.");
  let puts=0;
  const gl=backend==="software" ? null : countGl(), uploaded=() => gl ? gl.uploads+gl.rewrites : 0;
  if (!gl) {
    const ctx=canvas.getContext("2d");
    if (!ctx) throw new Error("A 2D context is required.");
    const put=ctx.putImageData.bind(ctx);
    ctx.putImageData=((...args: Parameters<CanvasRenderingContext2D["putImageData"]>)=>{puts++; return put(...args);}) as CanvasRenderingContext2D["putImageData"];
  }
  const scene=cityMesh(); scene.ground(0,0,35,20,0,"#c5c5b5");
  const paint=testPainter(backend,canvas,scene);
  const camera=(yaw: number,plan=false)=>cityCamera([-18,18,-11,11],7,{yaw,tilt:.64,zoom:1,orbitPan:{x:0,y:0}},w,h,plan);
  function picture(cam: SceneCamera,marks?: ReturnType<typeof view.prepare>) {
    paint.draw(cam,1,null,null,undefined,null,marks);
    pixels?.clearRect(0,0,w,h); pixels?.drawImage(canvas,0,0);
    return pixels?.getImageData(0,0,w,h).data ?? new Uint8ClampedArray();
  }
  const difference=(a: Uint8ClampedArray,b: Uint8ClampedArray) => {let n=0; for (let k=0;k<a.length;k+=4)
    if (Math.abs((a[k] ?? 0)-(b[k] ?? 0))+Math.abs((a[k+1] ?? 0)-(b[k+1] ?? 0))+Math.abs((a[k+2] ?? 0)-(b[k+2] ?? 0))>15) n++; return n;};
  const counts: PilotResult["counts"]=[];
  let titleBuffers: number | undefined;
  for (const yaw of [-.65,2.49]) {
    const cam=camera(yaw), marks=view.prepare(cam), unmarked=picture(cam), marked=picture(cam,marks);
    let mint=0,rim=0;
    for(let i=0;i<marked.length;i+=4) {
      const red=marked[i] ?? 0, green=marked[i+1] ?? 0;
      if((marked[i+3] ?? 0)>220 && green>red) {
        if(red>200 && green>240) mint++;
        if(red+4<green && red<133 && green<155) rim++;
      }
    }
    counts.push({mint,rim,ink:difference(marked,unmarked)});
    titleBuffers ??=uploaded();
  }
  const orbitUploads=uploaded()-(titleBuffers ?? 0), cam=camera(-.65), names=view.prepare(cam);
  const alone=picture(cam,names), lit=view.prepare(cam,{hoverId:area.id});
  const underline=picture(cam,lit), active=lit.highlight?.title;
  const accent=active?.accent.faces[0];
  if (!active || !accent) throw new Error("The hovered district has a title with an underline.");
  const t=accent.points, mean=(k: 0|1|2) => t.reduce((sum,p)=>sum+(p[k] ?? 0),0)/t.length;
  const p=active.project([mean(0),mean(1),mean(2)]);
  let underlined=0;
  for(let y=Math.floor(p.y)-2;y<=Math.ceil(p.y)+2;y++) for(let x=Math.floor(p.x)-3;x<=Math.ceil(p.x)+3;x++) {
    const k=(y*w+x)*4, green=underline[k+1] ?? 0;
    if(green>(underline[k] ?? 0)+12 && Math.abs(green-(alone[k+1] ?? 0))>20) underlined++;
  }
  const clearedUnderline=difference(picture(cam,names),alone);
  const first=names.titles[0];
  if (!first) throw new Error("The opening view names the district.");
  const wall=cityMesh(); wall.ground(0,0,35,20,0,"#c5c5b5"); fence(wall,cam,first.at);
  paint.replace(wall);
  const behind=difference(picture(cam),picture(cam,names));
  paint.replace(scene);
  const plan=camera(0,true), clean=view.prepare(plan,{plan:true}), marked=view.prepare(plan,{plan:true,hoverId:area.id});
  const baseline=picture(plan,clean), hover=picture(plan,marked);
  const settledPuts=puts, settledBuffers=uploaded();
  const stable=difference(hover,picture(plan,marked));
  const addedPuts=puts-settledPuts, addedBuffers=uploaded()-settledBuffers;
  const at=(data: Uint8ClampedArray,x: number,z: number) => {
    const p=plan.project([x,0,z]), k=4*(Math.floor(p.y)*w+Math.floor(p.x));
    return Array.from(data.subarray(k,k+3));
  };
  const changed=(x: number,z: number) => at(hover,x,z).some((v,i)=>Math.abs(v-(at(baseline,x,z)[i] ?? 0))>10);
  const topology=[changed(-10,0),changed(13,4),changed(0,0),changed(10,3)];
  const clear=difference(baseline,picture(plan,clean));
  const repeat=difference(hover,picture(plan,marked));
  paint.dispose();
  const returned=gl?.deleted ?? 0;
  gl?.restore();
  return { counts,underlined,clearedUnderline,behind,topology,stable,clear,repeat,orbitUploads,addedPuts,addedBuffers,returned };
}

test("WebGL and the software painter draw the same extrusions, footprints and real occlusion without a new upload on orbit", {
  skip:!process.env.NOOPOLIS_PLAYWRIGHT,
},async t => {
  const [{chromium},{build}]=await Promise.all([
    import(process.env.NOOPOLIS_PLAYWRIGHT ?? "playwright-core") as Promise<typeof import("playwright-core")>,import("esbuild")]);
  const {outputFiles}=await build({stdin:{resolveDir:fileURLToPath(new URL(".",import.meta.url)),contents:
    'import {cityMesh} from "../../../shared/three/city-mesh.ts"; import {sceneCamera as cityCamera} from "../../../shared/layout/scene-camera.ts";' +
    'import {countGl,testPainter} from "../../../shared/view/painter-test-support.ts";' +
    'import {createDistrictView} from "./city-district-view.ts"; window.districtPilot=b=>('+
      renderPilot.toString()+')(b,cityMesh,cityCamera,testPainter,countGl,createDistrictView,'+shape.toString()+','+fence.toString()+');'
  },bundle:true,write:false,format:"iife"});
  const browser=await chromium.launch({headless:true,channel:"chrome"}); t.onTestFinished(()=>browser.close());
  const page: Page=await browser.newPage({offline:true});
  await page.addScriptTag({content:outputFiles[0]?.text ?? ""});
  for(const backend of ["webgl","software"] as const) {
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
