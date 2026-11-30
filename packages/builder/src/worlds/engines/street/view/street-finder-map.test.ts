// @ts-nocheck
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { metropolisScene } from "../three/street-models.ts";
import { finderGeometry, finderProjection, mapPath } from "../layout/street-finder-geometry.ts";

function checkGeometry(city) {
  const geometry = finderGeometry(city);
  for (const [id, district] of city.districtFootprints) {
    assert.equal(geometry.areas.find(a => a.id === id).path, district.loops.map(points => mapPath(points,true)).join(""));
  }
  assert.equal(geometry.buildings.length,city.buildings.size);
  for (const [id,b] of city.buildings) assert.ok(geometry.buildings.some(shape => shape.id === id &&
    shape.path.startsWith(mapPath([[b.x-b.shell.width/2,b.z-b.shell.depth/2]]))));
  assert.ok(geometry.rail.length>0);
  assert.equal(finderGeometry({...city,transit:undefined}).rail,"");
}

test("the fitted street atlas uses actual starter footprints and installed track",()=>{
  const city=metropolisScene(canalMetropolis(2)); checkGeometry(city);
  assert.equal(finderProjection(city.bounds,0,350),null);
  for (const [w,h] of [[310,190],[730,280],[500,540]]) {
    const projection=finderProjection(city.bounds,w,h);
    for (const x of city.bounds.slice(0,2)) for (const z of city.bounds.slice(2)) {
      const [sx,sy]=projection.point(x,z);
      assert.ok(sx>=1 && sx<w && sy>=1 && sy<h);
      const back=projection.world(sx,sy);
      assert.ok(Math.hypot(back[0]-x,back[1]-z)<1e-9);
    }
  }
});

test("the 200-agent atlas preserves the real canal, each neighborhood and each station corridor",()=>{
  const city=metropolisScene(canalMetropolis(50));checkGeometry(city);
  const g=finderGeometry(city), x=city.canalX,half=city.canalWidth/2,[,,n,f]=city.bounds;
  assert.equal(g.water,mapPath([[x-half,n],[x+half,n],[x+half,f],[x-half,f]],true));
  assert.equal(g.areas.length,5);
  const extra=[[[-20,-23],[-10,-23],[-12,25]]];
  assert.ok(finderGeometry({...city,waterPolygons:extra}).water.includes(mapPath(extra[0],true)));
  const town={...city,regions:new Map([["town",{}]]),districtFootprints:new Map([...city.districtFootprints,
    ["town",{loops:[...city.districtFootprints.values()].flatMap(a=>a.loops)}]])};
  assert.equal(finderGeometry(town).areas[0].id,"town","town footprint leaves child neighborhoods clickable above it");
});

const driver=process.env.NOOPOLIS_PLAYWRIGHT;
test("the atlas picks physical areas and terminals, follows a live agent and can be resized, panned and disposed",{skip:!driver},async t=>{
  const {build}=await import("esbuild"),{chromium}=await import(driver);
  const {outputFiles}=await build({stdin:{resolveDir:fileURLToPath(new URL(".",import.meta.url)),contents:`
    import {canalMetropolis} from '../../../../simulation/catalog/canal-ward.ts';import {metropolisScene} from '../three/street-models.ts';
    import {createFinderMap} from './street-finder-map.ts';import {createPlaceIndex} from '../layout/street-place-index.ts';
    const project=canalMetropolis(2),city=metropolisScene(project), {entries}=createPlaceIndex(city,project);
    const host=document.querySelector('main');window.pose=undefined;window.picks=[];window.previews=[];
    const api=createFinderMap(host,city,entries,{onPick:id=>picks.push(id),onPreview:id=>previews.push(id),getAgentPosition:id=>window.pose});
    window.atlas={api,entries,city};`},bundle:true,format:"iife",write:false});
  const browser=await chromium.launch({headless:true,channel:"chrome"}); t.onTestFinished(()=>browser.close());
  const page=await browser.newPage({viewport:{width:760,height:600},deviceScaleFactor:2});
  await page.context().setOffline(true);
  await page.setContent('<style>body{margin:0}main{position:relative;width:500px;height:340px}</style><main></main>');
  await page.addStyleTag({content:await readFile(new URL("../../../../../styles/street-finder-map.css",import.meta.url),"utf8")});
  await page.addScriptTag({content:outputFiles[0].text});
  const atlas=page.locator(".atlas-drawing"), ground=atlas.locator(":scope > g").first();
  const turn = () => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const actual=async selector=>atlas.locator(selector).evaluate(node=>{
    const r=node.getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2];
  });
  await turn();
  assert.equal(await atlas.locator(".atlas-terminal").count(),2);
  for (const mode of ["bus","train"]) {
    const pin=atlas.locator('.atlas-terminal[data-mode="'+mode+'"]');
    const station=await pin.getAttribute("data-finder-place");
    const point=await actual('.atlas-terminal[data-mode="'+mode+'"] rect');
    await page.mouse.move(...point);await page.mouse.click(...point);
    assert.equal(await page.evaluate(()=>picks.at(-1)),station);
    assert.equal(await page.evaluate(()=>previews.at(-1)),station);
  }
  await page.evaluate(()=>atlas.api.update({type:"neighborhood",matches:atlas.entries.filter(e=>e.type==="neighborhood"),activeId:"lockside"}));
  assert.equal(await atlas.locator('.atlas-selected-outline').getAttribute('d'),await atlas.locator('path[data-finder-place="lockside"]').getAttribute('d'));
  const anchor=await actual('[data-finder-place="lockside"]:is(path)');
  await page.mouse.click(...anchor);
  assert.equal(await page.evaluate(()=>picks.at(-1)),"lockside");
  await page.evaluate(()=>atlas.api.update({type:"building",matches:atlas.entries.filter(e=>e.type==="building")}));
  await page.mouse.click(...await actual('.atlas-building[data-finder-place="lockside-school"]'));
  assert.equal(await page.evaluate(()=>picks.at(-1)),"lockside-school");
  const initial=await ground.getAttribute("transform");
  await page.getByRole("button",{name:"Zoom map in"}).click();
  const zoomed=await ground.getAttribute("transform");assert.notEqual(zoomed,initial);
  await page.mouse.move(220,180);await page.mouse.down();await page.mouse.move(248,187,{steps:3});await page.mouse.up();
  assert.notEqual(await ground.getAttribute("transform"),zoomed);
  assert.equal(await page.evaluate(()=>picks.at(-1)),"lockside-school");
  await page.getByRole("button",{name:"Fit entire map"}).click();assert.equal(await ground.getAttribute("transform"),initial);
  await page.evaluate(()=>{
    const e=atlas.entries.find(e=>e.type==="agent");window.pose={at:[4,1,-6]};atlas.api.update({matches:[e],query:e.name,activeId:e.id});
  });
  const agent=atlas.locator('.atlas-symbol[data-kind="agent"]');
  assert.equal(await atlas.locator('.atlas-building[data-finder-place]').count(),0);
  const old=await agent.getAttribute("transform");
  await page.evaluate(()=>{window.pose={at:[7,1,-6]};atlas.api.refresh()});
  assert.notEqual(await agent.getAttribute("transform"),old);
  await page.evaluate(()=>{window.pose={offstage:true};atlas.api.refresh()});assert.equal(await agent.isVisible(),false);
  await page.evaluate(()=>document.querySelector('main').style.display="none");await turn();
  await page.evaluate(()=>{const host=document.querySelector('main');host.style.width="310px";host.style.height="170px";host.style.display="block"});await turn();
  assert.equal(await atlas.getAttribute("viewBox"),"0 0 310 170");
  await page.evaluate(()=>atlas.api.dispose());assert.equal(await page.locator('.finder-atlas').count(),0);
});
