import assert from "node:assert/strict";
import { test } from "vitest";
import { parse, stringify } from "yaml";
import { blankProject } from "../../simulation/catalog/index.ts";
import { metropolisGrid } from "../../simulation/cities/index.ts";
import { summitNeighborhood } from "../../simulation/catalog/summit-neighborhood-test-support.ts";
import { emptyWorkspace, validateSociety, type PublicTransport, type Society } from "@noopolis/model";
import { paletteSections } from "./palette-sections.ts";
import { authoredPublicServices, authoredStreetTraffic, configurePublicTransport, effectivePublicTransport, readPublicTransport } from "@noopolis/model";
import { editorTransitCapacity, installWorldPackage, removeTransportPackage, transportAction } from "../../simulation/world/index.ts";
import { projectFiles } from "../../simulation/export/index.ts";
import { at, find, must, readWorld, textFile } from "../../simulation/world/world-test-support.ts";

// The parts of an exported Simfile this test edits by hand.
interface NativeWorld {
  services?: Record<string, { stops: { dwell_ticks: number }[] }>;
  routes?: unknown;
  variables: Record<string, unknown>;
  spawnfile?: string;
}
interface PaletteButton { id: string; action?: string }

test("new cities pick their own public transport and old designs keep their implicit services", () => {
  assert.deepEqual(readPublicTransport(blankProject("New city")), {});
  assert.equal(readPublicTransport(blankProject("Workshop", "organization")), undefined);
  assert.deepEqual(readPublicTransport(summitNeighborhood()), { buses: {}, rail: { mode: "tram" } });
  const city: Society = metropolisGrid(1);
  assert.deepEqual(readPublicTransport(city), { buses: {}, rail: { mode: "train" } });
  delete must(city.liveSession).publicTransport;
  for (const person of city.people) delete person.trips;
  assert.deepEqual(effectivePublicTransport(city), { buses: {} });
  must(city.liveSession).streetTraffic = true;
  assert.deepEqual(effectivePublicTransport(city), { buses: {}, rail: { mode: "train" } });
  must(city.liveSession).streetTraffic = false;
  const rider = at(city.people, 0);
  rider.trips = [{ id: "ride", from: at(rider.teamIds, 0), to: at(rider.teamIds, -1), departure: "08:00", minutes: 20, channels: [], mode: "Tram" }];
  assert.deepEqual(effectivePublicTransport(city), { buses: {}, rail: { mode: "tram" } });
  assert.equal(readPublicTransport(city), undefined);
  must(city.liveSession).publicTransport = {};
  assert.deepEqual(effectivePublicTransport(city), {});
});

test("the palette composes and removes each service independently, with real fleet limits", () => {
  const city: Society = metropolisGrid(1);
  must(city.liveSession).publicTransport = {};
  const limits = editorTransitCapacity(city);
  assert.deepEqual(limits, { maxBuses: 2, defaultBuses: 1, rail: true });
  const buttons = (): PaletteButton[] => must(paletteSections({ ...emptyWorkspace(), favourites: [], libraries: [], savedAgents: [] }, city, city.id)
    .find(([label]) => label === "Simulation packages"))[1];
  assert.equal(find(buttons(), b => b.id === "bus-service").action, "world-package");
  installWorldPackage(city, "bus-service");
  assert.equal(find(buttons(), b => b.id === "bus-service").action, "remove-world-package");
  installWorldPackage(city, "rail-service");
  configurePublicTransport(city, { rail: { mode: "tram" }, buses: { count: 2 } }, limits);
  assert.deepEqual(readPublicTransport(city), { buses: { count: 2 }, rail: { mode: "tram" } });
  for (const count of [0, -1, 1.25, "1", 3]) {
    // Saved designs are untrusted JSON, so the fleet size may arrive as any value.
    const input: PublicTransport = JSON.parse(JSON.stringify({ buses: { count } }));
    assert.throws(() => configurePublicTransport(city, input, limits), /whole number|space for up to 2/);
    assert.equal(must(city.liveSession?.publicTransport?.buses).count, 2);
  }
  assert.throws(() => validateSociety({ ...city, liveSession: { publicTransport: { rail: { mode: "flight" } } } }), /train or tram/);
  assert.throws(() => installWorldPackage(city, "bus-service"), /already installed/);
  removeTransportPackage(city, "bus-service");
  assert.deepEqual(effectivePublicTransport(city), { rail: { mode: "tram" } });
  const files = projectFiles(city);
  const manifest: { publicTransport: unknown; world: string } = JSON.parse(textFile(files, "live-session.json"));
  assert.deepEqual(manifest.publicTransport, readPublicTransport(city));
  assert.deepEqual(Object.values(must(readWorld(textFile(files, manifest.world)).services)).map(s => s.mode), ["tram"]);
  removeTransportPackage(city, "rail-service");
  assert.deepEqual(effectivePublicTransport(city), {});
});

test("a native fleet keeps its timetable while a second package is added or removed", () => {
  const city: Society = metropolisGrid(1);
  must(city.liveSession).publicTransport = { buses: {} };
  const files = projectFiles(city);
  const manifest: { world: string } = JSON.parse(textFile(files, "live-session.json"));
  const world: NativeWorld = parse(textFile(files, manifest.world));
  const line = at(Object.values(must(world.services)), 0);
  at(line.stops, 0).dwell_ticks += 3;
  world.variables.street_traffic_distance = { scope: "global", initial: 12 };
  world.spawnfile = "./Spawnfile";
  const source = stringify(world);
  city.worldFiles = { Simfile: source };
  must(city.liveSession).publicTransport = {};
  assert.equal(authoredStreetTraffic(city), true);
  assert.deepEqual(authoredPublicServices(city), world.services);
  assert.deepEqual(effectivePublicTransport(city), { buses: { count: 1 } });
  const action = must(transportAction(city, "bus-service"));
  assert.equal("note" in action ? action.note : undefined, "Defined in your Simfile");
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
