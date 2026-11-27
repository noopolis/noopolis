import assert from "node:assert/strict";
import test from "node:test";
import { parse, stringify } from "yaml";
import { canalMetropolis } from "./canal-ward.js";
import { europeanDistrict } from "./european-district.js";
import { emptyWorkspace, validateSociety } from "./model.js";
import { paletteSections } from "./palette.js";
import { blankProject } from "./projects.js";
import { authoredPublicServices, authoredStreetTraffic, configurePublicTransport, effectivePublicTransport, readPublicTransport } from "./public-transport.js";
import { editorTransitCapacity, installWorldPackage, removeTransportPackage, transportAction } from "./simulation.js";
import { projectFiles } from "./spawnfile.js";

test("new cities pick their own public transport and old designs keep their implicit services", () => {
  assert.deepEqual(readPublicTransport(blankProject("New city")), {});
  assert.equal(readPublicTransport(blankProject("Workshop", "organization")), undefined);
  assert.deepEqual(readPublicTransport(europeanDistrict()), { buses: {}, rail: { mode: "tram" } });
  const city = canalMetropolis(1);
  assert.deepEqual(readPublicTransport(city), { buses: {}, rail: { mode: "train" } });
  delete city.liveSession.publicTransport;
  for (const person of city.people) delete person.trips;
  assert.deepEqual(effectivePublicTransport(city), { buses: {} });
  city.liveSession.streetTraffic = true;
  assert.deepEqual(effectivePublicTransport(city), { buses: {}, rail: { mode: "train" } });
  city.liveSession.streetTraffic = false;
  city.people[0].trips = [{ mode: "Tram" }];
  assert.deepEqual(effectivePublicTransport(city), { buses: {}, rail: { mode: "tram" } });
  assert.equal(readPublicTransport(city), undefined);
  city.liveSession.publicTransport = {};
  assert.deepEqual(effectivePublicTransport(city), {});
});

test("the palette composes and removes each service independently, with real fleet limits", () => {
  const city = canalMetropolis(1);
  city.liveSession.publicTransport = {};
  const limits = editorTransitCapacity(city);
  assert.deepEqual(limits, { maxBuses: 2, defaultBuses: 1, rail: true });
  const buttons = () => paletteSections(emptyWorkspace(), city, city.id)
    .find(([label]) => label === "Simulation packages")[1];
  assert.equal(buttons().find(b => b.id === "bus-service").action, "world-package");
  installWorldPackage(city, "bus-service");
  assert.equal(buttons().find(b => b.id === "bus-service").action, "remove-world-package");
  installWorldPackage(city, "rail-service");
  configurePublicTransport(city, { rail: { mode: "tram" }, buses: { count: 2 } }, limits);
  assert.deepEqual(readPublicTransport(city), { buses: { count: 2 }, rail: { mode: "tram" } });
  for (const count of [0, -1, 1.25, "1", 3]) {
    assert.throws(() => configurePublicTransport(city, { buses: { count } }, limits), /whole number|space for up to 2/);
    assert.equal(city.liveSession.publicTransport.buses.count, 2);
  }
  assert.throws(() => validateSociety({ ...city, liveSession: { publicTransport: { rail: { mode: "flight" } } } }), /train or tram/);
  assert.throws(() => installWorldPackage(city, "bus-service"), /already installed/);
  removeTransportPackage(city, "bus-service");
  assert.deepEqual(effectivePublicTransport(city), { rail: { mode: "tram" } });
  const files = projectFiles(city);
  const manifest = JSON.parse(files["live-session.json"]);
  assert.deepEqual(manifest.publicTransport, readPublicTransport(city));
  assert.deepEqual(Object.values(parse(files[manifest.world]).services).map(s => s.mode), ["tram"]);
  removeTransportPackage(city, "rail-service");
  assert.deepEqual(effectivePublicTransport(city), {});
});

test("a native fleet keeps its timetable while a second package is added or removed", () => {
  const city = canalMetropolis(1);
  city.liveSession.publicTransport = { buses: {} };
  const files = projectFiles(city);
  const world = parse(files[JSON.parse(files["live-session.json"]).world]);
  const line = Object.values(world.services)[0];
  line.stops[0].dwell_ticks += 3;
  world.variables.street_traffic_distance = { scope: "global", initial: 12 };
  world.spawnfile = "./Spawnfile";
  const source = stringify(world);
  city.worldFiles = { Simfile: source };
  city.liveSession.publicTransport = {};
  assert.equal(authoredStreetTraffic(city), true);
  assert.deepEqual(authoredPublicServices(city), world.services);
  assert.deepEqual(effectivePublicTransport(city), { buses: { count: 1 } });
  assert.equal(transportAction(city, "bus-service").note, "Defined in your Simfile");
  assert.throws(() => removeTransportPackage(city, "bus-service"), /defined in your Simfile/);
  installWorldPackage(city, "rail-service");
  assert.deepEqual(readPublicTransport(city), { rail: { mode: "train" } });
  removeTransportPackage(city, "rail-service");
  assert.deepEqual(effectivePublicTransport(city), { buses: { count: 1 } });
  assert.equal(city.worldFiles.Simfile, source);
  delete world.services;
  delete world.routes;
  city.worldFiles.Simfile = stringify(world);
  assert.deepEqual(authoredPublicServices(city), {});
});
