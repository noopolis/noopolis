import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { test, type TestContext } from "vitest";
import { sha256Hex } from "../population/sha256.ts";
import { parseProjectWorld } from "./world-sidecars.ts";

const execute = promisify(execFile);

interface SidecarVector {
  name: string;
  valid: boolean;
  files: Record<string, string>;
}

const placesJson = JSON.stringify({
  home: { label: "Home" },
  work: { label: "Work" },
}) + "\n";
const placesSha = sha256Hex(placesJson);

const routesYaml = [
  "commute:",
  "  from: home",
  "  to: work",
  "  travel_ticks: 2",
  "",
].join("\n");
const routesSha = sha256Hex(routesYaml);

const placesYml = [
  "plaza:",
  "  label: Plaza",
  "",
].join("\n");
const placesYmlSha = sha256Hex(placesYml);

const dupJson = '{"home":{"label":"One"},"home":{"label":"Two"}}\n';
const dupJsonSha = sha256Hex(dupJson);

const dupYaml = "home:\n  label: One\nhome:\n  label: Two\n";
const dupYamlSha = sha256Hex(dupYaml);

const arrayJson = '["not-an-object"]\n';
const arrayJsonSha = sha256Hex(arrayJson);

const longPath = `./${"a".repeat(252)}.json`;

const VECTORS: readonly SidecarVector[] = [
  {
    name: "valid JSON places + YAML routes sidecars",
    valid: true,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-ok",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./world-data/places.json, sha256: ${placesSha} }`,
        `  routes: { path: ./data/routes.yaml, sha256: ${routesSha} }`,
        "",
      ].join("\n"),
      "world-data/places.json": placesJson,
      "data/routes.yaml": routesYaml,
    },
  },
  {
    name: "valid nested .yml sidecar outside world-data/",
    valid: true,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-yml",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./nested/sub/places.yml, sha256: ${placesYmlSha} }`,
        "",
      ].join("\n"),
      "nested/sub/places.yml": placesYml,
    },
  },
  {
    name: "invalid 0.1 Simfile declaring data",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.1"',
        "name: parity-v01",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "places.json": placesJson,
    },
  },
  {
    name: "invalid empty data map",
    valid: false,
    files: {
      Simfile: 'simfile_version: "0.2"\nname: parity-empty\nclock: { seed: parity, tick: 1s }\ndata: {}\n',
    },
  },
  {
    name: "invalid unknown data section key",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-unknown",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  rules: { path: ./places.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "places.json": placesJson,
    },
  },
  {
    name: "invalid extra property on data entry",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-extra",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.json, sha256: ${placesSha}, extra: true }`,
        "",
      ].join("\n"),
      "places.json": placesJson,
    },
  },
  {
    name: "invalid path without ./ prefix",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-no-dot",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: places.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "places.json": placesJson,
    },
  },
  {
    name: "invalid dotfile segment path",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-dotfile",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./.hidden.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      ".hidden.json": placesJson,
    },
  },
  {
    name: "invalid unsupported extension (.geojson)",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-ext",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.geojson, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "places.geojson": placesJson,
    },
  },
  {
    name: "invalid non-ASCII segment path",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-nonascii",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: "./caf\\u00e9.json", sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "caf\u00e9.json": placesJson,
    },
  },
  {
    name: "invalid path exceeding 256 code units",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-longpath",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ${longPath}, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
    },
  },
  {
    name: "invalid uppercase sha256 digest",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-upper-sha",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.json, sha256: ${placesSha.toUpperCase()} }`,
        "",
      ].join("\n"),
      "places.json": placesJson,
    },
  },
  {
    name: "invalid sha256 digest mismatch (tampered sidecar)",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-tamper",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "places.json": placesJson.replace("Home", "Tampered"),
    },
  },
  {
    name: "invalid missing sidecar file",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-missing",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./missing.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
    },
  },
  {
    name: "invalid duplicate sidecar path across sections",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-dup-path",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./same.json, sha256: ${placesSha} }`,
        `  routes: { path: ./same.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "same.json": placesJson,
    },
  },
  {
    name: "invalid inline and sidecar collision for same section",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-collision",
        "clock: { seed: parity, tick: 1s }",
        "places:",
        "  home: { label: Inline }",
        "data:",
        `  places: { path: ./places.json, sha256: ${placesSha} }`,
        "",
      ].join("\n"),
      "places.json": placesJson,
    },
  },
  {
    name: "invalid duplicate key in JSON sidecar",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-dup-json",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.json, sha256: ${dupJsonSha} }`,
        "",
      ].join("\n"),
      "places.json": dupJson,
    },
  },
  {
    name: "invalid duplicate key in YAML sidecar",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-dup-yaml",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.yaml, sha256: ${dupYamlSha} }`,
        "",
      ].join("\n"),
      "places.yaml": dupYaml,
    },
  },
  {
    name: "invalid non-object root in JSON sidecar",
    valid: false,
    files: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: parity-array-root",
        "clock: { seed: parity, tick: 1s }",
        "data:",
        `  places: { path: ./places.json, sha256: ${arrayJsonSha} }`,
        "",
      ].join("\n"),
      "places.json": arrayJson,
    },
  },
];

async function runSimfileCli(dir: string, bin: string): Promise<boolean> {
  const isJs = /\.[cm]?js$/u.test(bin);
  const cmd = isJs ? process.execPath : bin;
  const args = isJs ? [bin, "validate", "Simfile"] : ["validate", "Simfile"];
  try {
    await execute(cmd, args, { cwd: dir, timeout: 30_000 });
    return true;
  } catch {
    return false;
  }
}

test("parseProjectWorld matches expected verdict on all shared sidecar parity vectors", () => {
  for (const vector of VECTORS) {
    let ok = true;
    try {
      parseProjectWorld(vector.files, "Simfile");
    } catch {
      ok = false;
    }
    assert.equal(ok, vector.valid, `parseProjectWorld verdict for "${vector.name}"`);
  }
});

test(
  "parseProjectWorld and simfile CLI agree on all shared valid and invalid sidecar vectors",
  { skip: !process.env.SIMFILE_BIN, timeout: 60_000 },
  async (t: TestContext) => {
    const simfileBin = process.env.SIMFILE_BIN!;
    const root = await mkdtemp(path.join(tmpdir(), "noopolis-sidecar-parity-"));
    t.onTestFinished(() => rm(root, { recursive: true, force: true }));

    for (let i = 0; i < VECTORS.length; i++) {
      const vector = VECTORS[i]!;
      const dir = path.join(root, `vec-${i}`);
      await mkdir(dir, { recursive: true });
      for (const [rel, body] of Object.entries(vector.files)) {
        const target = path.join(dir, rel);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, body);
      }

      let modelOk = true;
      try {
        parseProjectWorld(vector.files, "Simfile");
      } catch {
        modelOk = false;
      }
      const cliOk = await runSimfileCli(dir, simfileBin);
      assert.equal(modelOk, vector.valid, `parseProjectWorld verdict for "${vector.name}"`);
      assert.equal(cliOk, vector.valid, `simfile CLI verdict for "${vector.name}"`);
      assert.equal(modelOk, cliOk, `parity mismatch on "${vector.name}"`);
    }
  },
);
