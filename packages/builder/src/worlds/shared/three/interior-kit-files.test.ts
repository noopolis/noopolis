import assert from "node:assert/strict";
import { test } from "vitest";
import type { Person } from "@noopolis/model";
import { loadModelFile } from "#body-models";
import { citySolids, fixtureSheet, furnishCafe, furnishRoom, placeFixture, useKitDetail } from "../layout/index.ts";
import { readGlb } from "./body-glb.ts";
import { preloadInteriorKit, preloadStreetKit } from "./interior-kit-files.ts";
import { trafficInstances } from "./traffic-models.ts";
import { readFile } from "node:fs/promises";

test("every indoor and street fixture has both authored meshes with valid parts and triangle counts", async () => {
  for (const kind of ["interior", "street"]) {
    const file = new URL(`../layout/${kind}-kit.json`, import.meta.url);
    const kit = JSON.parse(await readFile(file, "utf8")) as {
      fixtures: Record<string, { near: number; far: number; colors?: Record<string, string> }>;
      colors: Record<string, string>;
    };
    for (const detail of ["near", "far"] as const) {
      const prefix = kind === "street" ? "street-" : "";
      const { meshes } = readGlb(await loadModelFile("interiors/" + prefix + detail));
      assert.equal(meshes.size, Object.keys(kit.fixtures).length);
      for (const [name, sheet] of Object.entries(kit.fixtures)) {
        const key = name + "/" + detail, mesh = meshes.get(key);
        assert.ok(mesh, key);
        assert.equal(mesh.indices.length, sheet[detail] * 3, key);
        assert.ok(sheet[detail] > 0 && sheet[detail] <= (detail === "near" ? 2600 : 180), key);
        assert.ok(mesh.positions.every(Number.isFinite) && mesh.indices.every(index => index * 3 < mesh.positions.length), key);
        for (const part of mesh.parts) assert.ok(sheet.colors?.[part] ?? kit.colors[part], key + ": " + part);
      }
    }
  }
});

test("the woven rug pattern leaves the fabric open to light at both detail levels", async () => {
  for (const detail of ["near", "far"]) {
    const { meshes } = readGlb(await loadModelFile("interiors/" + detail));
    const { partOf, parts, fields } = meshes.get("rug/" + detail)!;
    const fabric = parts.indexOf("fabric");
    assert.ok(partOf.includes(fabric));
    partOf.forEach((part, vertex) => {
      if (part === fabric) assert.ok(fields[4 * vertex]! > .9, detail + " rug fabric is in shadow");
    });
  }
});

test("the espresso station has twin portafilters, two pressure gauges, wands, cups and a bean hopper", async () => {
  const { meshes } = readGlb(await loadModelFile("interiors/near"));
  const station = meshes.get("espresso/near")!, grinder = meshes.get("grinder/near")!;
  const points = (part: string) => Array.from(station.partOf, (id, index) => station.parts[id] === part
    ? [station.positions[index * 3]!, station.positions[index * 3 + 1]!, station.positions[index * 3 + 2]!] as const : null)
    .filter(p => p !== null);
  const sheet = fixtureSheet("espresso");
  assert.deepEqual(sheet.size, [.86, .585, .56]);
  assert.ok(grinder.parts.includes("beans"));
  assert.ok(points("porcelain").some(([, y]) => y > .58));
  assert.ok(points("metal-dark").some(([, y, z]) => y < .09 && z > .22));
  for (const side of [-1, 1]) {
    const contact = sheet.contacts[side < 0 ? "left" : "right"];
    assert.deepEqual(contact, [side * .178, .17, .114]);
    assert.ok(points("dark").some(([x, y, z]) => x * side > .2 && y < .27 && z > .25));
    assert.ok(points("porcelain").some(([x, y, z]) => x * side > .05 && y > .4 && z > .2));
    assert.ok(points("chrome").some(([x, y, z]) => x * side > .35 && y < .13 && z > .2));
  }
});

test("original seats, mattress and kitchen work points retain their local coordinates", () => {
  assert.deepEqual(fixtureSheet("office-chair").contacts.seat, [0, .5, .02]);
  assert.deepEqual(fixtureSheet("dining-chair").contacts.seat, [0, .5, .02]);
  assert.deepEqual(fixtureSheet("cafe-chair").contacts.seat, [0, .48, .02]);
  assert.deepEqual(fixtureSheet("sofa-seat").contacts.seat, [0, .44, .1]);
  assert.deepEqual(fixtureSheet("bed").contacts.edge, [.8, .52, 0]);
  assert.deepEqual(fixtureSheet("cooker-60").contacts.use, [0, 0, .62]);
  assert.deepEqual(fixtureSheet("cooker-60").contacts.stove, [0, .92, 0]);
  assert.deepEqual(fixtureSheet("fridge").contacts.use, [0, 0, .78]);
  assert.deepEqual(fixtureSheet("fridge").hinge, [.3, .64, .28]);
});

test("the console and hand-held devices have grip or power points without fetching any models", () => {
  assert.deepEqual(fixtureSheet("game-console").contacts.power, [.123, .05, .102]);
  assert.deepEqual(fixtureSheet("game-controller").contacts.left, [-.056, .031, 0]);
  assert.deepEqual(fixtureSheet("game-controller").contacts.right, [.056, .031, 0]);
  assert.deepEqual(fixtureSheet("phone").contacts.grip, [0, .053, 0]);
  assert.equal(placeFixture(citySolids(), "phone", [0, 0, 0], 0), false);
});

test("signal phase meshes replace cached posts and share the same mount and instance buffers", async () => {
  const draw = () => trafficInstances(["red", "amber", "green", "red"].map((phase, index) => ({
    id: String(index), mode: "signal", vehicleModel: "signal-" + phase, at: [3, .1, 5], scale: .4, heading: .31,
  })));
  const before = draw();
  await preloadStreetKit();
  const after = draw();
  assert.equal(after.length, 4);
  assert.equal(after[0]!.mesh, after[3]!.mesh);
  for (const [index, item] of after.entries()) {
    const old = before[index]!;
    assert.notEqual(item.mesh, old.mesh);
    assert.ok(item.mesh.faces.length > old.mesh.faces.length);
    assert.deepEqual(item.at, old.at);
    assert.equal(item.heading, old.heading);
    assert.equal(item.scale, old.scale);
  }
});

test("the cafe kit keeps the same staff, seated guests, counter aisle and offset as the stand-ins", async () => {
  const people = ["maker", "runner"].map((id, index): Person => ({
    id, name: id, role: "Barista", stationary: !index, teamIds: ["cafe"], tools: [], traits: [],
    story: "", goal: "", instructions: "", runtime: { name: "picoclaw" },
  }));
  const draw = () => {
    const mesh = citySolids();
    const layout = furnishCafe({ m: mesh, x: 2, w: 7, back: -3.5, front: 2.3 }, { name: "Cafe", type: "cafe", people });
    return { mesh, layout };
  };
  const before = draw();
  await preloadInteriorKit();
  for (const detail of ["far", "near"] as const) {
    const prior = useKitDetail(detail);
    try {
      const { mesh, layout } = draw();
      assert.deepEqual(layout, before.layout);
      const counters = mesh.fixtures.filter(item => item.name === "counter");
      const machine = mesh.fixtures.find(item => item.name === "espresso")!, grinder = mesh.fixtures.find(item => item.name === "grinder")!;
      assert.equal(machine.at[1], grinder.at[1]);
      assert.equal(machine.heading, grinder.heading);
      assert.ok(Math.abs(machine.at[0]! - grinder.at[0]! - .55) < .001);
      assert.equal(counters.length, 3);
      assert.equal(counters[0]!.at[0], 2);
      for (const name of ["espresso", "grinder", "pastry-case", "cafe-table", "cafe-chair", "stool", "pendant"])
        assert.ok(mesh.fixtures.some(item => item.name === name), name);
      const front = counters[0]!.at[2]! - .36, back = counters[1]!.at[2]! + .22;
      assert.ok(Math.abs(front - back - .9) < 1e-8);
      assert.ok(layout.seats.every(seat => seat.z > back + .4 && seat.z < front - .4));
      for (const face of mesh.faces) for (const point of face.points)
        assert.ok(Math.abs(point[0]! - 2) <= 3.501 && Math.abs(point[2]!) <= 3.501, String(point));
    } finally { useKitDetail(prior); }
  }
});

test("the phone and TV display an RGBA image with a transparent pixel on their front glass", async () => {
  await preloadInteriorKit();
  const image = { width: 2, height: 2, data: Uint8Array.of(255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 255) };
  for (const name of ["tv-unit", "phone"] as const) {
    for (const detail of ["near", "far"] as const) {
      const mesh = citySolids(), sheet = fixtureSheet(name);
      assert.ok(placeFixture(mesh, name, [1, 0, 2], 0, { image, detail }));
      const pixels = mesh.faces.slice(sheet[detail]);
      assert.deepEqual(pixels.map(p => p.paint.rgb), [[1, 0, 0], [0, 0, 1]]);
      const [w, h, z] = sheet.display!;
      const [red, blue] = pixels;
      assert.ok(red!.points.every(p => p[1]! >= sheet.contacts.screen![1]! && Math.abs(p[0]! - 1 - z! - .0007) < 1e-6));
      assert.ok(Math.abs(red!.points[0]![2]! - red!.points[1]![2]! - w!) < 1e-6);
      assert.ok(Math.abs(blue!.points[0]![1]! + h! / 2 - sheet.contacts.screen![1]!) < 1e-6);
    }
  }
});

test("grid homes and halls use the authored pieces at both detail levels", async () => {
  await Promise.all([preloadInteriorKit(), preloadStreetKit()]);
  const place = { id: "home", kind: "house", use: "house", unitSites: [], plan: { floors: [] } };
  const slot = { index: 0, i: 0, x: 0, z: 0, rw: 10, far: -4, outerRight: 5, roman: false };
  const expected = {
    living: ["sofa-seat", "coffee-table", "plant"],
    bedroom: ["bed", "nightstand", "table-lamp", "wardrobe"],
    storage: ["stock-shelves", "trunk"],
    waiting: ["pew", "plant"],
    passage: ["kiosk", "berlin-bin"],
    "shop-floor": ["stock-shelves", "counter", "till"],
    workshop: ["desk", "stock-shelves", "trunk"],
  };
  for (const detail of ["far", "near"] as const) {
    const prior = useKitDetail(detail);
    try {
      for (const [type, names] of Object.entries(expected)) {
        const mesh = citySolids();
        furnishRoom(mesh, place, { type, name: type, people: [] }, slot);
        for (const name of names) assert.ok(mesh.fixtures.some(item => item.name === name), type + " needs " + name);
        for (const face of mesh.faces) for (const p of face.points)
          assert.ok(Math.abs(p[0]!) <= 5.01 && Math.abs(p[2]!) <= 4.01, type + " " + p.join(","));
      }
    } finally { useKitDetail(prior); }
  }
});
