import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { readDesign, validateSociety, writeDesign } from "@noopolis/model";
import { projectFromTemplate, registryDocument, registryTemplate } from "../../../../simulation/catalog/index.ts";
import { realHome, setRenderLook, type NormalizedLiveFrame } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import { clearMindHomeSpots, noteMindControlled, noteMindHomeAction, noteMindSimTime, eyeCamera, floorInWorld, linenFrame, streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { streetLive } from "./street-live.ts";
import { createStreetWalkers } from "./street-walkers.ts";
import { coupleFlat } from "./street-home-range.ts";
import { linenView } from "./street-linen-view.ts";
import { sleepPartners, streetLinen } from "./street-linen.ts";
import type { StreetCut } from "./street-playback-types.ts";

async function watchedFlat() {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian");
  assert.ok(home && home.floor !== undefined);
  const schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  const { beds, fixtures } = floorInWorld(home.building, home.floor);
  const bed = beds[0];
  assert.ok(bed);
  const cut: StreetCut = { layers: [], inside: { index: home.floor, beds, fixtures } };
  const camera = eyeCamera(bed.at, 0, .45, 54, 640, 480), observer = streetLinen(project, schedule);
  setRenderLook("detailed");
  return { home, cut, observer, look: (minute: number) =>
    observer.open(cut, camera, { localMinute: minute, tickSeconds: 60, tick: minute - 420, renderTick: minute - 420 } as NormalizedLiveFrame) };
}

test("looking into a flat cannot pull a mind-controlled cook back to make a bed", async ({ onTestFinished }) => {
  onTestFinished(() => { clearMindHomeSpots(); setRenderLook("current"); });
  const { home, cut, observer, look } = await watchedFlat();
  look(455);
  assert.equal(observer.housePhase(home.id, 455, "mara"), "linen");
  noteMindControlled(["mara", "julian"]);
  noteMindHomeAction("mara", home.id, "kitchen", "kettle", "boil water");
  look(455);
  assert.equal(observer.housePhase(home.id, 455, "mara"), "kitchen");
  assert.equal(observer.houseSpot(home.id, "mara", 455)?.room, "kitchen");
  assert.notEqual(observer.housePhase(home.id, 455, "julian"), "linen");
  assert.notEqual(cut.flat?.beds[0]?.stage, "making");
  noteMindControlled(["mara"]);
  look(455);
  assert.equal(observer.housePhase(home.id, 455, "julian"), "linen");
  assert.equal(observer.housePhase(home.id, 455, "mara"), "kitchen");
});

test("whoever decides alone eats for as long as their own act, not at the hours of the household", async ({ onTestFinished }) => {
  onTestFinished(() => { clearMindHomeSpots(); setRenderLook("current"); });
  const { home, cut, look } = await watchedFlat();
  noteMindControlled(["mara", "julian"]);
  noteMindSimTime(600 * 60);
  noteMindHomeAction("mara", home.id, "kitchen", "table", "eat", 540, 60);
  noteMindHomeAction("julian", home.id, "kitchen", "table", "sit down", 540);
  look(600);
  assert.deepEqual([...cut.flat!.meals!], [["mara", { elapsed: 60, duration: 600 }]]);
  look(604);
  assert.equal(cut.flat!.meals!.get("mara")?.elapsed, 300);
  // At the breakfast of the household nobody eats who did not choose to.
  look(497);
  noteMindSimTime(497 * 60);
  noteMindHomeAction("mara", home.id, "kitchen", "table", "sit down", 540);
  look(497);
  assert.equal(cut.flat!.meals!.size, 0);
});

test("the couple share one clock, keeper and basket across visits, observers and looks", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  const { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const cut: StreetCut = { layers: [], inside: { index: home.floor!, beds, fixtures } };
  const camera = eyeCamera(beds[0]!.at, 0, .45, 54, 640, 480), observer = streetLinen(project, schedule);
  const visit = (day: number, minute: number, other = false) => {
    const clock = { localMinute: minute, tickSeconds: 5, renderTick: 12 * (1440 * day + minute - 420) } as NormalizedLiveFrame;
    const visitor = other ? streetLinen(structuredClone(project), schedule) : observer;
    visitor.open(cut, camera, clock);
    assert.equal(cut.flat!.beds.length, 1);
    return cut.flat!.beds[0]!;
  };
  try {
    setRenderLook("detailed");
    const making = visit(0, 455);
    assert.equal(making.plan.keeper.id, "mara");
    assert.equal(making.stage, "making");
    assert.equal(observer.houseSpot(home.id, "mara", 455)?.rest?.act, "linen");
    assert.notEqual(observer.houseSpot(home.id, "julian", 455)?.rest?.act, "linen");
    const now = { localMinute: 455, tickSeconds: 60, renderTick: 35 } as NormalizedLiveFrame;
    observer.open(cut, camera, now, [{ id: "julian" }]);
    assert.equal(cut.flat!.beds[0]!.plan.keeper.id, "julian");
    assert.equal(observer.houseSpot(home.id, "julian", 455)?.rest?.act, "linen");
    observer.open(cut, camera, now, []);
    assert.equal(cut.flat!.beds[0]!.stage, "mess");
    assert.equal(cut.flat!.beds[0]!.straight, 0);
    assert.equal(visit(0, 470).stage, "made");
    assert.equal(visit(0, 840).stage, "sleep");
    assert.equal(visit(0, 1400).stage, "sleep");
    for (const worldLayout of ["athens", "florence"] as const) {
      const other = { ...cut };
      streetLinen({ ...project, worldLayout }, schedule).open(other, camera, { localMinute: 455, renderTick: 35 } as NormalizedLiveFrame);
      assert.equal(other.flat, undefined);
    }
    const stripped = visit(4, 470);
    assert.equal(stripped.stage, "bare");
    assert.equal(visit(4, 580).stage, "made");
    assert.deepEqual(visit(4, 470, true), stripped);
    assert.deepEqual(visit(0, 455, true), making);
    const sofa = fixtures?.findLast(f => f.name === "sofa-arm");
    assert.ok(sofa);
    const [x, y, z] = sofa.at;
    const frame = { localMinute: 720, tickSeconds: 5, renderTick: 3600 } as NormalizedLiveFrame;
    const nearSeat = eyeCamera([x! + .62, y! + 2 / 3, z!], 0, .35, 54, 640, 480);
    observer.open(cut, nearSeat, frame);
    assert.equal(cut.flat?.near, true);
    observer.open(cut, eyeCamera([x!, y! + 8, z!], 0, .35, 54, 640, 480), frame);
    assert.equal(cut.flat?.near, false);
    for (const look of ["current", "pixel"] as const) {
      setRenderLook(look);
      observer.open(cut, nearSeat, frame);
      assert.equal(cut.flat?.near, false);
      assert.deepEqual(visit(4, 470), stripped);
      assert.equal(cut.flat?.near, false);
      assert.equal(visit(0, 470).stage, "made");
      assert.equal(observer.housePhase(home.id, 455, "mara"), schedule.housePhase(home.id, 455, "mara"));
    }
    cut.amount = .6;
    observer.open(cut, camera, undefined);
    assert.equal(cut.flat, undefined);
  } finally { setRenderLook("current"); }
});

test("street traffic opens the room on a cold seek and keeps the resident on the correct side of the furniture", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const cut: StreetCut = { id: home.building.id, amount: 1, layers: [], inside: { index: home.floor!, beds, fixtures } };
  const camera = eyeCamera(beds[0]!.at, 0, .45, 54, 640, 480);
  const pane = { dataset: {}, closest: () => null, querySelector: () => null, append() {} };
  const canvas = standInCanvas({ parentElement: pane as unknown as HTMLElement, dataset: {}, getContext: () => null });
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => null, setAttribute() {}, remove() {} }) });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("getComputedStyle", () => ({}));
  setRenderLook("detailed");
  const live = streetLive(canvas, city, project, streetNavigation(city, project).resolve, createStreetWalkers(city, project));
  const set = (minute: number) => live.set({ localMinute: minute, tick: minute - 420, tickSeconds: 60,
    playbackSecondsPerTick: 60, agents: beds.map(b => ({ id: b.id, place: home.id, moving: false })) });
  const resident = () => live.traffic(cut, camera).items.find(t => t.body?.id === "mara")!;
  try {
    await set(455);
    resident();
    await vi.waitFor(() => {
      const item = resident();
      assert.equal(cut.flat?.beds[0]?.stage, "making");
      assert.equal(item.body?.rest?.act, "linen");
      const { origin, heading, unit, width } = linenFrame(beds[0]!);
      const side = (item.at[2]! - origin[2]) * Math.cos(heading) - (item.at[0]! - origin[0]) * Math.sin(heading);
      assert.ok(Math.abs(side) / unit > width / 2 + .2);
    });
    const atBreakfast = async (second: number) => {
      await set(480 + second / 60);
      return live.traffic(cut, camera).items.filter(t => t.body?.sit?.dining).map(t => [t.body!.id, t.body!.sit!.settled]);
    };
    for (const [minute, elapsed, duration] of [[497.5, 1050, 2100], [800, 1200, 2400], [1297.5, 1350, 2700], [481, 60, 2100]] as const) {
      await set(minute);
      resident();
      for (const bed of beds) assert.deepEqual(cut.flat?.meals?.get(bed.id), { elapsed, duration });
    }
    const arrival = await atBreakfast(5);
    assert.deepEqual(arrival.map(a => a[0]).sort(), ["julian", "mara"]);
    assert.ok(arrival.every(([, t]) => Number(t) > 0 && Number(t) < 1));
    assert.deepEqual(await atBreakfast(30), []);
    assert.deepEqual(await atBreakfast(5), arrival);
    const leaving = async (second: number) => {
      await set(515 + second / 60);
      return live.traffic(cut, camera).items.flatMap(t => t.body?.sit?.rising ? [[t.body.id, t.body.sit.settled]] : []);
    };
    const first = await leaving(1);
    assert.deepEqual(first.map(([id]) => id), ["julian"]);
    const both = await leaving(2);
    assert.equal(both.length, 2);
    assert.deepEqual(await leaving(1), first);
    assert.deepEqual(await leaving(2), both);
    await set(515 + 2 / 60);
    assert.equal(live.traffic(cut, camera).items.filter(t => t.body?.sit?.dining && t.body.sit.rising).length, 2);
    for (const [start, end] of [[527, 645], [655, 770], [845, 930], [940, 1050], [780, 820], [1275, 1320], [560, 700], [905, 1020], [1100, 1140]] as const) {
      const expected = start === 780 || start === 1275 ? ["julian", "mara"] : [527, 655, 845, 940].includes(start) ? ["mara"] : ["julian"];
      for (const [minute, rising] of [[start, false], [end, true]] as const) {
        const ids = new Set<string>();
        for (const second of [2, 6, 10, 14, 18, 22, 26, 30, 34, 38]) {
          await set(minute + second / 60);
          for (const { body } of live.traffic(cut, camera).items) {
            if (!body?.sit?.dining || !!body.sit.rising !== rising) continue;
            assert.equal(body.sit.reading, undefined);
            assert.equal(!!body.sit.meal, start === 780 || start === 1275);
            ids.add(body.id!);
          }
        }
        assert.deepEqual([...ids].sort(), expected, "chair transition at " + minute);
      }
    }
    // Seeking back into reading must not replay the pickup.
    await set(1060);
    const readers = live.traffic(cut, camera).items.filter(t => t.body?.rest?.act === "read");
    assert.equal(readers.length, 2);
    assert.ok(readers.every(t => (t.body?.sit?.reading?.elapsed ?? 0) >= 2.45));
    const places = [...cut.flat!.books!];
    assert.deepEqual(places.map(([id, seat]) => [id, seat.side]).sort(), [["julian", -1], ["mara", 1]]);
    await set(1109.99);
    assert.ok(Math.abs(resident().body!.sit!.reading!.remaining - .6) < .001);
    await set(1112);
    assert.notEqual(resident().body?.rest?.act, "read");
    assert.deepEqual([...cut.flat!.books!], places);
    await set(1230);
    assert.equal(resident().body?.posture, "seated");
    await set(435);
    assert.ok(resident().body?.bed);
    await set(435.15);
    assert.ok(resident().body?.bed?.exit);
    await set(435.55);
    assert.equal(resident().body?.bed, undefined);
    assert.ok(cut.flat?.pyjamas?.has("mara"));
    await set(447);
    resident();
    assert.ok(!cut.flat?.pyjamas?.has("mara"));
    setRenderLook("pixel");
    resident();
    assert.ok(!cut.flat?.near);
  } finally {
    live.dispose();
    vi.unstubAllGlobals();
    setRenderLook("current");
  }
});

test("a project started from the couple card activates detailed flat mode by assigned characters, never by project id", async () => {
  const fromCard = projectFromTemplate(registryTemplate("society/scene-covid-couple"), "Covid 2020 couple, Almagro");
  assert.notEqual(fromCard.id, "society-scene-covid-couple");
  await loadStreetData(fromCard);
  const city = streetContext(fromCard)()!.city, home = city.places.get("home-mara-julian")!;
  const schedule = streetLocator(city, fromCard, streetNavigation(city, fromCard).resolve);
  const { beds, fixtures } = floorInWorld(home.building, home.floor!);
  const unit = linenFrame(beds[0]!).unit;
  const farFixture = { ...fixtures![0]!, at: [beds[0]!.at[0]! + 16 * unit, beds[0]!.at[1]!, beds[0]!.at[2]!] };
  const cutFor = (): StreetCut => ({ layers: [], inside: { index: home.floor!, beds, fixtures: [...fixtures!, farFixture] } });
  const nearBed = eyeCamera(beds[0]!.at, 0, .45, 54, 640, 480);
  const nearFarFixture = eyeCamera(farFixture.at, 0, .45, 54, 640, 480);
  const frame = { localMinute: 425, tickSeconds: 60, renderTick: 5 } as NormalizedLiveFrame;
  try {
    setRenderLook("detailed");
    // Exercises street-linen-view.ts (range gate on fixtures beyond bed preload range) and street-linen.ts together.
    const view = linenView(fromCard, schedule);
    const cut = cutFor();
    view.open(cut, nearFarFixture, frame, []);
    assert.equal(cut.flat?.near, true);
    await vi.waitFor(() => {
      view.open(cut, nearFarFixture, frame, []);
      assert.equal(cut.flat?.lockdown, true);
      assert.equal(cut.flat?.near, true);
      assert.ok(cut.flat?.pyjamas?.has("mara"));
    });
    // Renamed project, renamed and reordered people, saved with another id, then exported and imported.
    const renamed = readDesign(writeDesign({
      ...fromCard,
      id: "saved-earlier-flat-01",
      name: "Renamed flat",
      people: [...fromCard.people].reverse().map((p, i) => ({ ...p, name: "Resident " + i })),
    }));
    const importedCut = cutFor();
    streetLinen(renamed, schedule).open(importedCut, nearBed, frame);
    assert.equal(importedCut.flat?.lockdown, true);
    assert.equal(importedCut.flat?.near, true);
    // A society without both assigned characters stays off lockdown mode, even with the old registry id and names.
    const oneMissing = { ...fromCard, id: "society-scene-covid-couple", people: fromCard.people.filter(p => p.character !== "almagro/julian") };
    const noCharacters = {
      ...fromCard,
      id: "society-scene-covid-couple",
      people: fromCard.people.map(p => {
        const copy = { ...p };
        delete copy.character;
        return copy;
      }),
    };
    const otherCity = projectFromTemplate(registryTemplate("society/buenos-aires-almagro"));
    for (const other of [oneMissing, noCharacters]) {
      assert.equal(coupleFlat(other), false);
      const otherCut = cutFor();
      const otherView = linenView(other, schedule);
      otherView.open(otherCut, nearFarFixture, frame, []);
      assert.equal(otherCut.flat?.near, false);
      streetLinen(other, schedule).open(otherCut, nearBed, frame);
      assert.equal(otherCut.flat?.lockdown, false);
    }
    assert.equal(coupleFlat(otherCity), false);
    await loadStreetData(otherCity);
    const almagroCity = streetContext(otherCity)()!.city;
    const almagroHome = [...almagroCity.places.values()].find(p => p.floor !== undefined && floorInWorld(p.building, p.floor).beds.length);
    assert.ok(almagroHome);
    const almagroSchedule = streetLocator(almagroCity, otherCity, streetNavigation(almagroCity, otherCity).resolve);
    const { beds: almagroBeds, fixtures: almagroFixtures } = floorInWorld(almagroHome.building, almagroHome.floor!);
    const almagroCut: StreetCut = { layers: [], inside: { index: almagroHome.floor!, beds: almagroBeds, fixtures: almagroFixtures } };
    streetLinen(otherCity, almagroSchedule).open(almagroCut, eyeCamera(almagroBeds[0]!.at, 0, .45, 54, 640, 480), frame);
    assert.equal(almagroCut.flat?.lockdown, false);
  } finally {
    setRenderLook("current");
  }
});

test("Berlin pilot homes activate residents mode by building id and layout, never by project id or display name", async () => {
  const fromCard = projectFromTemplate(registryTemplate("society/berlin"), "Berlin");
  const renamed = readDesign(writeDesign({ ...fromCard, id: "renamed-berlin-99", name: "Another Name" }));
  assert.equal(realHome(fromCard, "home-becker"), true);
  assert.equal(realHome(renamed, "home-hoffmann"), true);
  assert.equal(realHome(renamed, "home-yilmaz"), true);
  assert.equal(realHome(fromCard, "home-meyer"), false);
  assert.equal(realHome({ ...fromCard, worldLayout: "amsterdam" }, "home-becker"), false);
  await loadStreetData(renamed);
  const city = streetContext(renamed)()!.city;
  const schedule = streetLocator(city, renamed, streetNavigation(city, renamed).resolve);
  const frame = { localMinute: 180, tickSeconds: 60, renderTick: 5 } as NormalizedLiveFrame;
  try {
    for (const homeId of ["home-becker", "home-hoffmann", "home-yilmaz"] as const) {
      const home = city.places.get(homeId)!;
      const { beds, fixtures } = floorInWorld(home.building, home.floor!);
      const cut: StreetCut = { id: home.building.id, amount: 1, layers: [], inside: { index: home.floor!, beds, fixtures } };
      const nearBed = eyeCamera(beds[0]!.at, 0, .45, 54, 640, 480);
      setRenderLook("detailed");
      streetLinen(renamed, schedule).open(cut, nearBed, frame);
      assert.equal(cut.flat?.residents, true, `${homeId}: residents mode on in Detailed`);
      assert.equal(cut.flat?.lockdown, false, `${homeId}: not Almagro lockdown`);
      assert.equal(cut.flat?.near, true, `${homeId}: near in Detailed`);
      assert.ok((cut.flat?.pyjamas?.size ?? 0) > 0, `${homeId}: sleeping residents wear night clothes`);
      for (const look of ["current", "pixel"] as const) {
        setRenderLook(look);
        streetLinen(renamed, schedule).open(cut, nearBed, frame);
        assert.equal(cut.flat?.near, false, `${homeId}: stays off in ${look}`);
      }
    }
  } finally {
    setRenderLook("current");
  }
});

test("a paired hold requires a partner link and two known adult ages", () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const [a, b] = project.people;
  assert.ok(a && b);
  assert.equal(sleepPartners(project).get(a.id), b.id);
  assert.equal(sleepPartners({ ...project, relations: [] }).size, 0);
  const pair = { people: [a, b], relations: project.relations };
  const withoutAge = { ...a };
  delete withoutAge.age;
  assert.equal(sleepPartners({ ...pair, people: [withoutAge, b] }).size, 0);
  assert.equal(sleepPartners({ ...pair, people: [a, { ...b, age: 17 }] }).size, 0);
  assert.equal(sleepPartners({ ...pair, people: [{ ...a, householdRole: "child" }, b] }).size, 0);
});
