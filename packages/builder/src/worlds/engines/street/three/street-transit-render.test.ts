import { openPlaceFinder } from "../../../../../scripts/place-finder-driver.ts";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import type { TestContext } from "vitest";
import type { Page } from "playwright-core";
import { parse, stringify } from "yaml";
import type { PublicTransport, Society } from "@noopolis/model";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { metropolisScene, neighborhoodScene } from "../layout/street-models.ts";
import { streetPose } from "./street-movement.ts";
import type { StreetLocate } from "./street-movement.ts";
import type { StreetRoute } from "../layout/street-router-types.ts";
import { frontageObstacles } from "../layout/street-transit-furniture.ts";
import { streetContext } from "../layout/street-paths-context.ts";

type Row = number[];
// What these tests read of a session frame and of the world file behind it.
interface FrameVehicle { id: string; mode: string; service?: string; at: Row; lap?: number; layoverUntil?: number; passengers: string[] }
interface FrameAgent { id: string; stage?: string; service?: string; board?: string; alight?: string }
interface Frame { vehicles?: FrameVehicle[]; agents: FrameAgent[]; weather?: null; daylight?: null }
interface World { services: Record<string, { terminal: string }> }
// The page's street harness, which the bundled script below puts on the window.
interface Harness {
  draw(frame: Frame): void;
  point(at: Row): { x: number; y: number };
  changed(first: Frame, second: Frame): number;
}
declare global { interface Window { placeTransit(project: Society, software: boolean): void; street: Harness } }
const need = <T>(value: T | null | undefined, what = "value"): T => {
  if (value === null || value === undefined) throw new Error("missing " + what);
  return value;
};
const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")) as
  { createSession(input: ReturnType<typeof sessionInput>): { step(): { frame: Frame } } };
const options = (mode?: string): PublicTransport => mode === "bus" ? { buses:{count:1} } : mode ? { rail:{mode} } : {};
const close = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.slice(0,3).map((v,i) => v-(b[i] ?? NaN))) < .001;

function fixture(mode?: string) {
  const project = canalMetropolis(2), home = need(project.teams.find(t => t.id === "home-alder")).name;
  const office = need(project.teams.find(t => t.id === "lockside-works")).name;
  project.liveSession = { ...project.liveSession, publicTransport:options(mode), startMinute:470, ticks:24, weather:false, daylight:false };
  for (const actor of project.people) actor.trips = [];
  need(project.people[0]).trips = [{ id:"to-work", from:home, to:office, departure:"08:00", minutes:30, mode:mode || "bus", channels:[] }];
  const input = sessionInput(projectFiles(project)), run = createSession(input);
  const world: World = parse(input.world);
  return { project, world, frames:Array.from({length:18},() => run.step().frame) };
}

test("stations, tracks and waiting riders occupy the actual signed terminal, including after a source is reopened", () => {
  const {project:off} = fixture();
  for (const build of [metropolisScene,neighborhoodScene]) assert.equal(build(off).transit?.stations.size,0);
  for (const mode of ["bus","train","tram"]) {
    const {project,world,frames} = fixture(mode), city = metropolisScene(project), context = need(streetContext(project)());
    const router: StreetRoute = context.router, locate: StreetLocate = context.locate;
    const stations = [...need(city.transit).stations.values()], terminal=need(stations.find(s => s.terminal));
    assert.equal(terminal.mode,mode);
    assert.equal(terminal.stop,need(world.services[terminal.line]).terminal);
    const range = need(city.mesh.owners.get(terminal.id));
    assert.ok(range.faces.length > 70 && need(range.max[1]) > need(terminal.walk[1])+1.65);
    const blocked = frontageObstacles(city);
    assert.equal(blocked(need(terminal.at[0]),need(terminal.walk[1])+.54,need(terminal.at[2])),false,
      "The station shelter fits beside the apartments' projecting entrance awning");
    assert.equal(city.mesh.owners.has("@track/"+mode),mode!=="bus");
    const bodies = frames.map(f=>need(f.vehicles?.find(v=>v.mode===mode)));
    const first = need(bodies[0]);
    assert.ok(close(terminal.ride,first.at));
    assert.ok(need(first.layoverUntil) > 1 && bodies.every(b=>b.id===first.id));
    assert.ok(bodies.some(b=>!close(terminal.ride,b.at)) && bodies.some(b=>b.lap && close(terminal.ride,b.at)));
    const rider = need(project.people[0]), index=frames.findIndex(f=>f.agents.find(a=>a.id===rider.id)?.stage==="riding");
    const agent=need(need(frames[index]).agents.find(a=>a.id===rider.id));
    const pose=streetPose({...agent,moving:true,vehicleAt:need(bodies[index]).at,vehicleMode:mode},locate,router,rider);
    assert.ok(pose.onboard && close(need(pose.at),need(bodies[index]).at));
    assert.equal(pose.mode,mode);
    const waiting=streetPose({...agent,stage:"waiting",moving:true},locate,router,rider);
    const board=need(router.transitJourney(mode,"home-alder","lockside-works",{line:agent.service,board:agent.board,alight:agent.alight})).board;
    assert.ok(close(need(waiting.at),board.walk));
    assert.equal(waiting.surface,mode==="bus" ? "bus-stop" : "platform");
    delete need(project.liveSession).publicTransport;
    project.worldFiles={Simfile:stringify(world)};
    const restored=need([...need(metropolisScene(project).transit).stations.values()].find(s=>s.terminal));
    assert.equal(restored.name,terminal.name); assert.ok(close(restored.ride,terminal.ride));
    project.cityArchitecture="roman"; delete project.worldFiles; need(project.liveSession).publicTransport=options(mode);
    assert.equal(metropolisScene(project).transit?.stations.size,0);
  }
});

const harness = `
import "../../../../../styles/main.css";
import { renderWorldPane } from "../../../../workbench/world-pane/index.ts";
import {mountScene} from "../../../manifest.ts";
import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
import { initialView } from "../../../../workbench/shared/initial-view.ts";
import {metropolisScene} from "../layout/street-models.ts";
let graph;
window.placeTransit=(project,software) => {
  graph?.dispose();
  const panel=document.querySelector(".map-panel"), ui=initialView(project), city=metropolisScene(project);
  renderWorldPane(panel, project, ui.focus);
  const canvas=panel.querySelector("#orbit"), space=canvas.parentElement;
  if (software) {
    const get=canvas.getContext.bind(canvas); canvas.getContext=(type,opt)=>type==="2d"?get(type,opt):null;
  }
  graph=mountScene(canvas,project,ui,()=>{}, {focusChanged(){},visitScene(){},sameSkin(){return true;}});
  const point=at=>{
    const cam=cityCamera(city.bounds,city.height,ui,space.clientWidth,space.clientHeight,ui.cityPlan,ui.cityAnchor);
    const p=cam.project(at), box=space.getBoundingClientRect();
    return {x:p.x+box.left,y:p.y+box.top};
  };
  window.street={ draw:frame=>graph.setLiveFrame(frame), point, camera:()=>[ui.zoom,ui.yaw,ui.tilt],
    pixels() {
      graph.draw();
      const copy=document.createElement("canvas");copy.width=canvas.width;copy.height=canvas.height;
      const ctx=copy.getContext("2d");ctx.drawImage(canvas,0,0);
      return ctx.getImageData(0,0,copy.width,copy.height).data;
    },
    changed(first,second) {
      this.draw(first);const before=this.pixels();this.draw(second);const after=this.pixels();
      let n=0;for(let i=0;i<before.length;i+=4)
        if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>16)n++;
      return n;
    },
  };
};
`;

async function transitBrowser(t: TestContext) {
  const [{chromium},{build}]=await Promise.all([
    import(process.env.NOOPOLIS_PLAYWRIGHT ?? "playwright-core") as Promise<typeof import("playwright-core")>,import("esbuild")]);
  const bundle=await build({stdin:{contents:harness,resolveDir:fileURLToPath(new URL(".",import.meta.url))},bundle:true,
    write:false,outdir:"out",format:"iife",logLevel:"silent",loader:{".webp":"dataurl",".svg":"dataurl",".woff2":"dataurl"}});
  const file=(ext: string)=>need(bundle.outputFiles.find(f=>f.path.endsWith(ext))).text;
  const browser=await chromium.launch({channel:"chrome",headless:true});t.onTestFinished(()=>browser.close());
  return async (mobile: boolean): Promise<Page> => {
    const page=await browser.newPage({viewport:mobile?{width:390,height:720}:{width:1040,height:720},hasTouch:mobile,reducedMotion:"reduce"});
    t.onTestFinished(()=>page.close());page.setDefaultTimeout(3500);await page.context().setOffline(true);
    await page.setContent('<style>'+file(".css")+'</style><div class="editor-deck" data-view="3d" style="position:fixed;inset:0">'+
      '<section class="map-panel" data-pane="world"></section></div>');
    await page.addScriptTag({content:file(".js")});
    return page;
  };
}

test("at a focused station the physical service can be inspected at rest, departs and returns in both painters", {
  skip:!process.env.NOOPOLIS_PLAYWRIGHT, timeout:45000,
}, async t => {
  const open = await transitBrowser(t);
  const cases=[fixture("bus"),fixture("train"),fixture("tram"),fixture()];
  for(const mobile of [false,true]) {
    const page=await open(mobile);
    for(const {project,frames} of cases) {
      const first=need(frames[0]);
      await page.evaluate<void,[Society,boolean,Frame]>(([p,sw,f])=>{const w=window;w.placeTransit(p,sw);w.street.draw(f);},[project,mobile,first]);
      const pane=page.locator(".orbit-pane"), stops=await openPlaceFinder(page);
      const body=first.vehicles?.find(v=>v.service);
      if(!body) {
        assert.equal(await pane.getAttribute("data-transit-stations"),"0");
        assert.equal(await stops.getByRole("option",{name:/station$/i}).count(),0);
        await stops.getByRole("button",{name:"Close finder"}).click(); continue;
      }
      const kind=body.mode.charAt(0).toUpperCase()+body.mode.slice(1), name=kind+" station";
      await stops.getByRole("option",{name,exact:true}).click();
      assert.equal(await pane.getAttribute("data-cutaway"),"", "Framing a transport station keeps the adjoining home closed");
      const at=await page.evaluate((at: Row)=>window.street.point([at[0] ?? 0,(at[1] ?? 0)+1.04,at[2] ?? 0]),body.at);
      if(mobile) await page.touchscreen.tap(at.x,at.y); else await page.mouse.move(at.x,at.y);
      const tip=page.locator('.city-tip[data-vehicle="'+body.id+'"]');
      await tip.waitFor();assert.ok((await tip.innerText()).includes("Resting at "+name));
      if(process.env.NOOPOLIS_LIVE_ARTIFACTS) {
        await mkdir(process.env.NOOPOLIS_LIVE_ARTIFACTS,{recursive:true});
        await pane.screenshot({path:process.env.NOOPOLIS_LIVE_ARTIFACTS+"/"+body.mode+(mobile?"-phone":"")+".png"});
      }
      const distant=need(frames.find(f=>f.vehicles?.some(v=>v.id===body.id && !close(v.at,body.at))));
      const away=await page.evaluate<number,[Frame,Frame]>(([a,b])=>window.street.changed(a,b),[first,distant]);
      assert.ok(away>90,kind+" changes the actual city pixels when it departs");
      const returned=need(frames.find(f=>f.vehicles?.some(v=>v.id===body.id && v.lap && Number.isFinite(v.layoverUntil))));
      const quiet=(f: Frame): Frame=>({...f,agents:[],weather:null,daylight:null});
      const held=await page.evaluate<number,[Frame,Frame]>(([a,b])=>window.street.changed(a,b),[quiet(first),quiet(returned)]);
      assert.equal(held,0,"An empty terminal at the same recorded layover restores its exact pixels");
      const aboard=need(frames.find(f=>f.vehicles?.some(v=>v.id===body.id && v.passengers.length)));
      await page.evaluate((f: Frame)=>window.street.draw(f),aboard);
      assert.equal(await pane.getAttribute(body.mode==="bus"?"data-live-bus-riders":"data-live-rail-riders"),"1");
    }
  }
});

test("finding the train station in Canal Metropolis brings its waiting riders into view", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 45000,
}, async t => {
  const project = canalMetropolis(50);
  // Four riders from the recorded 08:25 morning at the Lockside terminal.
  // A fixed frame keeps a change to the timetable independent of the camera.
  const riders: [string, string, string, number][] = [
    ["coil-010", "home-arbor", "lockside-school", 2], ["flux-167", "home-opal", "lockside-works", 2],
    ["luma-005", "home-amber", "lockside-school", 8], ["luma-018", "home-ash", "lockside-school", 8],
  ];
  const crowd = { tick: 13, agents: riders.map(([id, from, to, departedAt]) => ({ id, from, to, departedAt, stage: "waiting", stageProgress: 0,
    mode: "train", service: "rail-line/canal-metropolis", board: "rail/0/-0.26", alight: "rail/0/0.26",
    progress: 1 / 3, at: [-7.28, .169, 12.02, 1.5707963268] })) };
  const open = await transitBrowser(t);
  for (const mobile of [false, true]) {
    const page = await open(mobile);
    await page.evaluate<void, [Society, boolean, typeof crowd]>(([p, sw, f]) => { const w = window; w.placeTransit(p, sw); w.street.draw(f); },
      [project, mobile, crowd]);
    const finder = await openPlaceFinder(page);
    await finder.getByRole("option", { name: "Train station", exact: true }).click();
    const pixels = await page.evaluate((frame: typeof crowd) => frame.agents.map(rider => window.street.changed(frame, {
      ...frame, agents: frame.agents.filter(a => a.id !== rider.id),
    })), crowd);
    assert.ok(pixels.every(count => count > 12), "each recorded rider changes visible pixels at ordinary station focus");
  }
});
