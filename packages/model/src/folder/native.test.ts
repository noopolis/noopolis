import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { worldFiles } from "../project/project-config.ts";
import { demo } from "../project/model.ts";
import { sha256Hex } from "../population/sha256.ts";
import { DATA_FILE_MAX_CODE_UNITS } from "../export/world-sidecars.ts";
import { BoundaryError } from "./fsafe.ts";
import { readSource } from "./import.ts";
import { nativeWorldFiles } from "./native.ts";

test("nativeWorldFiles accepts Simfile 0.1, 0.2 and 0.3 for root, board and preview worlds", async () => {
  for (const version of ["0.1", "0.2", "0.3"] as const) {
    const society = demo();
    const unmapped = new Set<string>();
    const files: Record<string, string> = {
      Simfile: `simfile_version: "${version}"\nname: ward\nspawnfile: ./Spawnfile\nclock:\n  seed: ward\n  tick: 1s\n`,
      "board/Simfile": [
        `simfile_version: "${version}"`,
        "name: board",
        "spawnfile: ../Spawnfile",
        "clock:",
        "  seed: board",
        "  tick: 1s",
        "world:",
        "  id: district",
        ...(version !== "0.1"
          ? ["actors:", "  ada:", "    policy: agent", "    entity: entity:ada", "    senses: [sense:board]"]
          : ["  grants:", "    ada:", "      entity: entity:ada", "      senses: [sense:board]"]),
        "",
      ].join("\n"),
      "preview/Simfile": `simfile_version: "${version}"\nname: ward\nspawnfile: '../Spawnfile' # keep comment\nclock:\n  seed: ward\n  tick: 1s\n`,
      "live-session.json": JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 10, startMinute: 420 }),
    };
    await nativeWorldFiles(society, async (rel) => files[rel], unmapped);
    assert.deepEqual([...unmapped], []);
    assert.equal(society.worldFiles?.["board/Simfile"], files["board/Simfile"]);
    assert.equal(
      society.worldFiles?.Simfile,
      `simfile_version: "${version}"\nname: ward\nspawnfile: './Spawnfile' # keep comment\nclock:\n  seed: ward\n  tick: 1s\n`,
    );
  }
});

test("nativeWorldFiles rejects unsupported Simfile versions and sidecars", async () => {
  const society = demo();
  const unmapped = new Set<string>();
  await nativeWorldFiles(
    society,
    async (rel) => (rel === "Simfile" ? 'simfile_version: "0.4"\nname: next\nclock: { seed: s, tick: 1s }\n' : undefined),
    unmapped,
  );
  assert.equal(society.worldFiles, undefined);
  assert.deepEqual([...unmapped], ["Simfile references additional source in the original folder."]);

  const badPreview = demo();
  await assert.rejects(
    nativeWorldFiles(
      badPreview,
      async (rel) => {
        if (rel === "live-session.json") return JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 5, startMinute: 0 });
        if (rel === "preview/Simfile") return 'simfile_version: "0.4"\nspawnfile: ../Spawnfile\nclock: { seed: s, tick: 1s }\n';
        return undefined;
      },
      new Set(),
    ),
    /Invalid preview world link/,
  );
});

test("readSource opens a standalone Simfile 0.2 folder", async (t: TestContext) => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-simfile02-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  await mkdir(folder, { recursive: true });
  const simfile = 'simfile_version: "0.2"\nname: canal-plaza\nclock:\n  seed: plaza\n  tick: 1s\n';
  await writeFile(path.join(folder, "Simfile"), simfile);
  const opened = await readSource(folder, () => ({}));
  assert.equal(opened.society?.name, "canal-plaza");
  assert.equal(opened.society?.worldFiles?.Simfile, simfile);
});

test("readSource imports sidecars above 1 MiB and 16 MB combined up to spec caps while keeping non-sidecar limits", async (t: TestContext) => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-big-sidecar-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  await mkdir(path.join(folder, "data"), { recursive: true });

  // Two 10 MiB sidecars: each > 1 MiB (MAX_READ_BYTES) and combined 20 MiB > 16 MB project cap,
  // both well within the 16 MiB/file and 64 MiB/total spec caps.
  const pad = " ".repeat(10 * 1024 * 1024);
  const places = `{"home":{"label":"Home"}}${pad}`;
  const routes = `{"loop":{"from":"home","to":"home","travel_ticks":1}}${pad}`;
  const street = JSON.stringify({ type: "FeatureCollection", features: [] });
  const simfile = [
    'simfile_version: "0.2"',
    "name: huge-city",
    "clock: { seed: city, tick: 5s }",
    "map: ./street.geojson",
    "data:",
    `  places: { path: ./places.json, sha256: ${sha256Hex(places)} }`,
    `  routes: { path: ./data/routes.json, sha256: ${sha256Hex(routes)} }`,
    "",
  ].join("\n");
  await writeFile(path.join(folder, "Simfile"), simfile);
  await writeFile(path.join(folder, "places.json"), places);
  await writeFile(path.join(folder, "data", "routes.json"), routes);
  await writeFile(path.join(folder, "street.geojson"), street);

  const opened = await readSource(folder, () => ({}));
  assert.deepEqual(opened.unmapped, []);
  assert.ok(opened.society);
  assert.equal(opened.society.worldFiles?.["places.json"]?.length, places.length);
  assert.equal(opened.society.worldFiles?.["data/routes.json"]?.length, routes.length);
  assert.equal(opened.society.worldFiles?.["street.geojson"], street);

  // Import and export agree: worldFiles() accepts every imported ref outside world-data/.
  const exported = worldFiles(opened.society);
  assert.equal(exported["places.json"], places);
  assert.equal(exported["data/routes.json"], routes);
  assert.equal(exported["street.geojson"], street);

  // Non-sidecar files keep the 1 MiB MAX_READ_BYTES cap.
  const oversizeDocFolder = await mkdtemp(path.join(tmpdir(), "noopolis-big-doc-"));
  t.onTestFinished(() => rm(oversizeDocFolder, { recursive: true, force: true }));
  await writeFile(path.join(oversizeDocFolder, "Spawnfile"), 'spawnfile_version: "0.1"\nkind: agent\nname: ada\nworkspace:\n  docs:\n    system: AGENTS.md\n');
  await writeFile(path.join(oversizeDocFolder, "AGENTS.md"), "a".repeat(1024 * 1024 + 10));
  await assert.rejects(
    readSource(oversizeDocFolder, () => ({})),
    (error: unknown) => error instanceof BoundaryError && error.status === 413,
  );

  // A sidecar exceeding the 16 MiB spec cap is rejected with BoundaryError(413), not silently dropped.
  const oversizeSidecarFolder = await mkdtemp(path.join(tmpdir(), "noopolis-oversize-sidecar-"));
  t.onTestFinished(() => rm(oversizeSidecarFolder, { recursive: true, force: true }));
  const tooBig = "{" + " ".repeat(DATA_FILE_MAX_CODE_UNITS) + "}";
  const tooBigSimfile = [
    'simfile_version: "0.2"',
    "name: too-big",
    "clock: { seed: s, tick: 1s }",
    "data:",
    `  places: { path: ./places.json, sha256: ${"0".repeat(64)} }`,
    "",
  ].join("\n");
  await writeFile(path.join(oversizeSidecarFolder, "Simfile"), tooBigSimfile);
  await writeFile(path.join(oversizeSidecarFolder, "places.json"), tooBig);
  await assert.rejects(
    readSource(oversizeSidecarFolder, () => ({})),
    (error: unknown) => error instanceof BoundaryError && error.status === 413,
  );

  // Combined sidecars exceeding the 64 MiB spec cap are also rejected with BoundaryError(413).
  const oversizeTotalFolder = await mkdtemp(path.join(tmpdir(), "noopolis-oversize-total-"));
  t.onTestFinished(() => rm(oversizeTotalFolder, { recursive: true, force: true }));
  const chunk = "{" + " ".repeat(14 * 1024 * 1024 - 2) + "}";
  const dummyHash = "0".repeat(64);
  const fiveSections = [
    'simfile_version: "0.2"',
    "name: too-big-total",
    "clock: { seed: s, tick: 1s }",
    "data:",
    `  places: { path: ./a.json, sha256: ${dummyHash} }`,
    `  navigation: { path: ./b.json, sha256: ${dummyHash} }`,
    `  routes: { path: ./c.json, sha256: ${dummyHash} }`,
    `  services: { path: ./d.json, sha256: ${dummyHash} }`,
    `  bodies: { path: ./e.json, sha256: ${dummyHash} }`,
    "",
  ].join("\n");
  await writeFile(path.join(oversizeTotalFolder, "Simfile"), fiveSections);
  for (const name of ["a.json", "b.json", "c.json", "d.json", "e.json"]) {
    await writeFile(path.join(oversizeTotalFolder, name), chunk);
  }
  await assert.rejects(
    readSource(oversizeTotalFolder, () => ({})),
    (error: unknown) => error instanceof BoundaryError && error.status === 413,
  );
});

test("preview/Simfile import validates sidecars like root Simfile (unmapped on reserved key, missing or tampered sidecar)", async () => {
  const placesJson = JSON.stringify({ home: { label: "Home" } });
  const digest = sha256Hex(placesJson);

  // Reserved sidecar key in preview/Simfile records unmapped instead of throwing outside try/catch.
  const reservedSociety = demo();
  const reservedUnmapped = new Set<string>();
  await nativeWorldFiles(
    reservedSociety,
    async (rel) => {
      if (rel === "live-session.json") return JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 5, startMinute: 0 });
      if (rel === "preview/Simfile") {
        return [
          'simfile_version: "0.2"',
          "name: bad-preview",
          "spawnfile: ../Spawnfile",
          "clock: { seed: s, tick: 1s }",
          "data:",
          `  places: { path: ./noopolis.json, sha256: ${digest} }`,
          "",
        ].join("\n");
      }
      if (rel === "preview/noopolis.json") return placesJson;
      return undefined;
    },
    reservedUnmapped,
  );
  assert.deepEqual([...reservedUnmapped], ["preview/Simfile references additional source in the original folder."]);
  assert.equal(reservedSociety.worldFiles, undefined);

  // Tampered sidecar in preview/Simfile fails parseProjectWorld and records unmapped rather than adopting corrupted data.
  const tamperedSociety = demo();
  const tamperedUnmapped = new Set<string>();
  await nativeWorldFiles(
    tamperedSociety,
    async (rel) => {
      if (rel === "live-session.json") return JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 5, startMinute: 0 });
      if (rel === "preview/Simfile") {
        return [
          'simfile_version: "0.2"',
          "name: tampered-preview",
          "spawnfile: ../Spawnfile",
          "clock: { seed: s, tick: 1s }",
          "data:",
          `  places: { path: ./world-data/places.json, sha256: ${digest} }`,
          "",
        ].join("\n");
      }
      if (rel === "preview/world-data/places.json") return placesJson.replace("Home", "Tampered");
      return undefined;
    },
    tamperedUnmapped,
  );
  assert.deepEqual([...tamperedUnmapped], ["preview/Simfile references additional source in the original folder."]);
  assert.equal(tamperedSociety.worldFiles, undefined);

  // Missing sidecar in preview/Simfile also records unmapped.
  const missingSociety = demo();
  const missingUnmapped = new Set<string>();
  await nativeWorldFiles(
    missingSociety,
    async (rel) => {
      if (rel === "live-session.json") return JSON.stringify({ version: 1, world: "preview/Simfile", ticks: 5, startMinute: 0 });
      if (rel === "preview/Simfile") {
        return [
          'simfile_version: "0.2"',
          "name: missing-preview",
          "spawnfile: ../Spawnfile",
          "clock: { seed: s, tick: 1s }",
          "data:",
          `  places: { path: ./world-data/places.json, sha256: ${digest} }`,
          "",
        ].join("\n");
      }
      return undefined;
    },
    missingUnmapped,
  );
  assert.deepEqual([...missingUnmapped], ["preview/Simfile references additional source in the original folder."]);
  assert.equal(missingSociety.worldFiles, undefined);
});

test("readSource checks combined sidecarTotal before buffering the next section", async (t: TestContext) => {
  const folder = await mkdtemp(path.join(tmpdir(), "noopolis-sidecar-precheck-"));
  t.onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const full16m = "{" + " ".repeat(DATA_FILE_MAX_CODE_UNITS - 2) + "}";
  const dummyHash = "0".repeat(64);
  const simfile = [
    'simfile_version: "0.2"',
    "name: exact-64m-plus-one",
    "clock: { seed: s, tick: 1s }",
    "data:",
    `  places: { path: ./a.json, sha256: ${dummyHash} }`,
    `  navigation: { path: ./b.json, sha256: ${dummyHash} }`,
    `  routes: { path: ./c.json, sha256: ${dummyHash} }`,
    `  services: { path: ./d.json, sha256: ${dummyHash} }`,
    `  bodies: { path: ./e.json, sha256: ${dummyHash} }`,
    "",
  ].join("\n");
  await writeFile(path.join(folder, "Simfile"), simfile);
  for (const name of ["a.json", "b.json", "c.json", "d.json"]) {
    await writeFile(path.join(folder, name), full16m);
  }
  // Invalid UTF-8 bytes in e.json: if buffered and decoded before checking remaining budget, this throws 422 instead of 413.
  await writeFile(path.join(folder, "e.json"), Buffer.from([0xff, 0xfe, 0xfd]));
  await assert.rejects(
    readSource(folder, () => ({})),
    (error: unknown) => error instanceof BoundaryError && error.status === 413,
  );
});
