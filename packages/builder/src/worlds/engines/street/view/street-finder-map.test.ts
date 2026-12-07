import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { test } from "vitest";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { metropolisScene } from "../layout/street-models.ts";
import { finderGeometry, finderProjection, mapPath, type FinderCity } from "../layout/street-finder-geometry.ts";
import type { PlaceEntry } from "../layout/street-place-index.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { FinderMap } from "./street-finder-map.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";

// The browser side of the atlas test: what the bundled page keeps on window.
declare global {
  var pose: { at?: number[]; offstage?: boolean } | undefined;
  var picks: string[];
  var previews: (string | null)[];
  var atlasMap: { api: FinderMap; entries: PlaceEntry[] };
}

// The geometry reads a scene through a looser slice than the scene is typed as.
const finderOf = (city: object): FinderCity => city as unknown as FinderCity;

function checkGeometry(city: StreetScene): void {
  const geometry = finderGeometry(finderOf(city));
  for (const [id, district] of city.districtFootprints ?? []) {
    assert.equal(geometry.areas.find(a => a.id === id)?.path, district.loops.map(points => mapPath(points,true)).join(""));
  }
  assert.equal(geometry.buildings.length,city.buildings.size);
  for (const [id,b] of city.buildings) assert.ok(geometry.buildings.some(shape => shape.id === id &&
    shape.path.startsWith(mapPath([[b.x-b.shell.width/2,b.z-b.shell.depth/2]]))));
  assert.ok(geometry.rail.length>0);
  assert.equal(finderGeometry(finderOf({...city,transit:undefined})).rail,"");
}

test("the fitted street atlas uses actual starter footprints and installed track",()=>{
  const city=metropolisScene(amsterdamGrid(2, { layout: "metropolis" })); checkGeometry(city);
  assert.equal(finderProjection(city.bounds,0,350),null);
  const sizes: [number, number][]=[[310,190],[730,280],[500,540]];
  for (const [w,h] of sizes) {
    const projection=finderProjection(city.bounds,w,h);
    assert.ok(projection);
    for (const x of city.bounds.slice(0,2)) for (const z of city.bounds.slice(2)) {
      const [sx,sy]=projection.point(x,z);
      assert.ok(sx>=1 && sx<w && sy>=1 && sy<h);
      const back=projection.world(sx,sy);
      assert.ok(Math.hypot(back[0]-x,back[1]-z)<1e-9);
    }
  }
});

test("the full Amsterdam atlas preserves the real canal, each neighborhood and each station corridor",()=>{
  const city=metropolisScene(amsterdamGrid(20, { layout: "metropolis" }));checkGeometry(city);
  const g=finderGeometry(finderOf(city)), x=city.canalX,half=(city.canalWidth ?? 0)/2,[,,n=0,f=0]=city.bounds;
  assert.ok(x !== null && x !== undefined);
  assert.equal(g.water,mapPath([[x-half,n],[x+half,n],[x+half,f],[x-half,f]],true));
  assert.equal(g.areas.length,5);
  const extra: [number, number][][]=[[[-20,-23],[-10,-23],[-12,25]]];
  assert.ok(finderGeometry(finderOf({...city,waterPolygons:extra})).water.includes(mapPath(extra[0] ?? [],true)));
  const footprints=city.districtFootprints ?? new Map();
  const town={...city,regions:new Map([["town",{}]]),districtFootprints:new Map([...footprints,
    ["town",{loops:[...footprints.values()].flatMap(a=>a.loops)}]])};
  assert.equal(finderGeometry(finderOf(town)).areas[0]?.id,"town","town footprint leaves child neighborhoods clickable above it");
});

test("finderGeometry caches by scene identity and invalidates when mesh faces grow", () => {
  const city = metropolisScene(amsterdamGrid(2, { layout: "metropolis" }));
  const first = finderGeometry(finderOf(city));
  const second = finderGeometry(finderOf(city));
  assert.strictEqual(second, first, "repeated calls reuse cached atlas geometry");
  city.mesh.faces.push({ points: [[0, 1, 0], [2, 1, 0], [2, 1, 2], [0, 1, 2]], paint: { css: "#abc" } } as unknown as (typeof city.mesh.faces)[number]);
  const after = finderGeometry(finderOf(city));
  assert.notStrictEqual(after, first, "cache invalidates when faces are added");
});

const driver=process.env.NOOPOLIS_PLAYWRIGHT;
test("the atlas picks physical areas and terminals, follows a live agent and can be resized, panned and disposed",{skip:!driver},async t=>{
  const {build}=await import("esbuild");
  const {outputFiles}=await build({stdin:{resolveDir:fileURLToPath(new URL(".",import.meta.url)),contents:`
    import {amsterdamGrid} from '../../../../simulation/catalog/city-slices.ts';import {metropolisScene} from '../layout/street-models.ts';
    import {createFinderMap} from './street-finder-map.ts';import {createPlaceIndex} from '../layout/street-place-index.ts';
    const project=amsterdamGrid(2, { layout: "metropolis" }),city=metropolisScene(project), {entries}=createPlaceIndex(city,project);
    const host=document.querySelector('main');window.pose=undefined;window.picks=[];window.previews=[];
    const api=createFinderMap(host,city,entries,{onPick:id=>picks.push(id),onPreview:id=>previews.push(id),getAgentPosition:id=>window.pose});
    window.atlasMap={api,entries};`},bundle:true,format:"iife",write:false});
  const browser=await launchChrome(); t.onTestFinished(()=>browser.close());
  const page: Page=await browser.newPage({viewport:{width:760,height:600},deviceScaleFactor:2});
  await page.context().setOffline(true);
  await page.setContent('<style>body{margin:0}main{position:relative;width:500px;height:340px}</style><main></main>');
  await page.addStyleTag({content:await readFile(new URL("../../../../../styles/street-finder-map.css",import.meta.url),"utf8")});
  const bundle=outputFiles[0]?.text;
  assert.ok(bundle);
  await page.addScriptTag({content:bundle});
  const atlas=page.locator(".atlas-drawing"), ground=atlas.locator(":scope > g").first();
  const turn = () => page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const actual=async (selector: string): Promise<[number, number]> => atlas.locator(selector).evaluate((node): [number, number] => {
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
  await page.evaluate(()=>atlasMap.api.update({type:"neighborhood",matches:atlasMap.entries.filter(e=>e.type==="neighborhood"),activeId:"de-wallen"}));
  assert.equal(await atlas.locator('.atlas-selected-outline').getAttribute('d'),await atlas.locator('path[data-finder-place="de-wallen"]').getAttribute('d'));
  const anchor=await atlas.locator('[data-finder-place="de-wallen"]:is(path)').evaluate((node): [number, number] => {
    const r=node.getBoundingClientRect(); return [r.x+r.width*0.25,r.y+r.height*0.25];
  });
  await page.mouse.click(...anchor);
  assert.equal(await page.evaluate(()=>picks.at(-1)),"de-wallen");
  await page.evaluate(()=>atlasMap.api.update({type:"building",matches:atlasMap.entries.filter(e=>e.type==="building")}));
  await page.mouse.click(...await actual('.atlas-building[data-finder-place="zeedijk-press"]'));
  assert.equal(await page.evaluate(()=>picks.at(-1)),"zeedijk-press");
  const initial=await ground.getAttribute("transform");
  await page.getByRole("button",{name:"Zoom map in"}).click();
  const zoomed=await ground.getAttribute("transform");assert.notEqual(zoomed,initial);
  await page.mouse.move(220,180);await page.mouse.down();await page.mouse.move(248,187,{steps:3});await page.mouse.up();
  assert.notEqual(await ground.getAttribute("transform"),zoomed);
  assert.equal(await page.evaluate(()=>picks.at(-1)),"zeedijk-press");
  await page.getByRole("button",{name:"Fit entire map"}).click();assert.equal(await ground.getAttribute("transform"),initial);
  await page.evaluate(()=>{
    const e=atlasMap.entries.find(e=>e.type==="agent");
    if (!e) throw new Error("The city has no agent");
    window.pose={at:[4,1,-6]};atlasMap.api.update({matches:[e],query:e.name,activeId:e.id});
  });
  const agent=atlas.locator('.atlas-symbol[data-kind="agent"]');
  assert.equal(await atlas.locator('.atlas-building[data-finder-place]').count(),0);
  const old=await agent.getAttribute("transform");
  await page.evaluate(()=>{window.pose={at:[7,1,-6]};atlasMap.api.refresh()});
  assert.notEqual(await agent.getAttribute("transform"),old);
  await page.evaluate(()=>{window.pose={offstage:true};atlasMap.api.refresh()});assert.equal(await agent.isVisible(),false);
  await page.evaluate(()=>{const host=document.querySelector<HTMLElement>('main');if (host) host.style.display="none";});await turn();
  await page.evaluate(()=>{const host=document.querySelector<HTMLElement>('main');if (host) {host.style.width="310px";host.style.height="170px";host.style.display="block";}});await turn();
  assert.equal(await atlas.getAttribute("viewBox"),"0 0 310 170");
  await page.evaluate(()=>atlasMap.api.dispose());assert.equal(await page.locator('.finder-atlas').count(),0);
});
