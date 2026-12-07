import { test } from "vitest";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { sha256Hex } from "../population/sha256.ts";
import { demo } from "../project/model.ts";
import { worldFiles } from "../project/project-config.ts";
import type { SimWorld } from "../project/simfile.ts";
import { MAX_WORLD_UTF8_BYTES, utf8ByteLength } from "./street-world-source.ts";
import {
  DATA_FILE_MAX_CODE_UNITS,
  MAX_WORLD_SIDECAR_UTF8_BYTES,
  parseProjectWorld,
  prefixSidecarFiles,
  referencedWorldFiles,
  streetWorldPackage,
} from "./world-sidecars.ts";

function largeNavigationWorld(nodeCount = 2400): SimWorld {
  const nodes: [number, number, number, number][] = [];
  const links: [number, number, string][] = [];
  for (let i = 0; i < nodeCount; i++) {
    nodes.push([i * 2.5, 0, (i % 40) * 3.1, 0]);
    if (i > 0) links.push([i - 1, i, `street-corridor-${Math.floor(i / 20)}`]);
  }
  return {
    simfile_version: "0.2",
    name: "big-city",
    clock: { seed: "city-1", tick: "5s" },
    places: {
      home: { label: "Home", at: 0 },
      work: { label: "Work", at: nodeCount - 1 },
    },
    navigation: {
      nodes,
      links,
      foot_spacing: 0.65,
      foot_detail: "adaptive",
    },
    presence: { alice: "home" },
  };
}

test("streetWorldPackage keeps small worlds inline with no sidecars", () => {
  const small: SimWorld = {
    simfile_version: "0.2",
    name: "tiny-office",
    clock: { seed: "office-1", tick: "1s" },
    places: { desk: { label: "Desk" } },
    presence: { alice: "desk" },
  };
  const pkg = streetWorldPackage(small);
  assert.deepEqual(pkg.files, {});
  const parsed = parse(pkg.source) as SimWorld;
  assert.equal(parsed.data, undefined);
  assert.equal(parsed.places?.desk?.label, "Desk");
});

test("streetWorldPackage splits large spatial sections into sha256-verified sidecars and round-trips", () => {
  const world = largeNavigationWorld();
  const pkg = streetWorldPackage(world);
  assert.ok(utf8ByteLength(pkg.source) < 4096, `main Simfile shrank to ${utf8ByteLength(pkg.source)} bytes`);
  assert.ok(utf8ByteLength(pkg.source) <= MAX_WORLD_UTF8_BYTES);
  assert.deepEqual(Object.keys(pkg.files).sort(), ["./world-data/navigation.json", "./world-data/places.json"]);
  assert.deepEqual(referencedWorldFiles(pkg.source).sort(), ["./world-data/navigation.json", "./world-data/places.json"]);

  const main = parse(pkg.source) as SimWorld;
  assert.equal(main.navigation, undefined);
  assert.equal(main.places, undefined);
  assert.ok(main.data?.navigation?.sha256.match(/^[0-9a-f]{64}$/u));
  assert.ok(main.data?.places?.sha256.match(/^[0-9a-f]{64}$/u));

  const projectFiles: Record<string, string> = {
    "preview/Simfile": pkg.source,
    ...prefixSidecarFiles("preview/Simfile", pkg.files),
  };
  const resolved = parseProjectWorld(projectFiles, "preview/Simfile");
  assert.deepEqual(resolved.world.places, world.places);
  assert.deepEqual(resolved.world.navigation, world.navigation);
  assert.deepEqual(resolved.sidecars, pkg.files);

  // Tampering any sidecar byte must fail verification.
  const placesFile = projectFiles["preview/world-data/places.json"] ?? "";
  const tampered: Record<string, string> = {
    ...projectFiles,
    "preview/world-data/places.json": placesFile.replace("Home", "Hacked"),
  };
  assert.throws(() => parseProjectWorld(tampered, "preview/Simfile"), /sha256 mismatch/);
});

test("streetWorldPackage enforces the per-sidecar 16 MiB cap", () => {
  const hugePlace: Record<string, { label: string }> = {};
  const label = "x".repeat(4000);
  for (let i = 0; i < Math.ceil(MAX_WORLD_SIDECAR_UTF8_BYTES / 4000) + 10; i++) {
    hugePlace[`place-${i}`] = { label };
  }
  const world: SimWorld = {
    simfile_version: "0.2",
    name: "too-big",
    clock: { seed: "s", tick: "1s" },
    places: hugePlace,
  };
  assert.throws(() => streetWorldPackage(world), RangeError);
});

test("parseProjectWorld enforces 0.2 version, inline exclusivity, size caps, duplicate keys, and cache isolation", () => {
  const placesJson = JSON.stringify({ home: { label: "Home" } });
  const digest = sha256Hex(placesJson);

  // Refuses data on simfile_version 0.1.
  const v01 = `simfile_version: "0.1"\nname: old\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./places.json, sha256: ${digest} }\n`;
  assert.throws(
    () => parseProjectWorld({ Simfile: v01, "places.json": placesJson }, "Simfile"),
    /0\.2 key/,
  );

  // Refuses inline + sidecar collision for the same section.
  const collision = `simfile_version: "0.2"\nname: col\nclock: { seed: s, tick: 1s }\nplaces:\n  home: { label: Inline }\ndata:\n  places: { path: ./places.json, sha256: ${digest} }\n`;
  assert.throws(
    () => parseProjectWorld({ Simfile: collision, "places.json": placesJson }, "Simfile"),
    /cannot be combined with inline places/,
  );

  // Refuses unknown sections, empty data, and duplicate data paths.
  assert.throws(
    () => parseProjectWorld({ Simfile: 'simfile_version: "0.2"\nname: x\nclock: { seed: s, tick: 1s }\ndata: {}\n' }, "Simfile"),
    /at least one section/,
  );
  assert.throws(
    () => parseProjectWorld({
      Simfile: `simfile_version: "0.2"\nname: x\nclock: { seed: s, tick: 1s }\ndata:\n  rules: { path: ./r.json, sha256: ${digest} }\n`,
      "r.json": placesJson,
    }, "Simfile"),
    /Unrecognized data section/,
  );
  assert.throws(
    () => parseProjectWorld({
      Simfile: `simfile_version: "0.2"\nname: x\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./same.json, sha256: ${digest} }\n  routes: { path: ./same.json, sha256: ${digest} }\n`,
      "same.json": placesJson,
    }, "Simfile"),
    /already referenced by data\.places/,
  );

  // Rejects duplicate keys in JSON and YAML sidecars.
  const dupJson = '{"home":{"label":"One"},"home":{"label":"Two"}}';
  assert.throws(
    () => parseProjectWorld({
      Simfile: `simfile_version: "0.2"\nname: x\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./places.json, sha256: ${sha256Hex(dupJson)} }\n`,
      "places.json": dupJson,
    }, "Simfile"),
    /Duplicate key "home"/,
  );
  const dupYaml = "home:\n  label: One\nhome:\n  label: Two\n";
  assert.throws(
    () => parseProjectWorld({
      Simfile: `simfile_version: "0.2"\nname: x\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./places.yaml, sha256: ${sha256Hex(dupYaml)} }\n`,
      "places.yaml": dupYaml,
    }, "Simfile"),
    /Invalid YAML/,
  );

  // Enforces per-file and combined code-unit caps.
  const dummyHash = "a".repeat(64);
  const oversized = " ".repeat(DATA_FILE_MAX_CODE_UNITS + 1);
  assert.throws(
    () => parseProjectWorld({
      Simfile: `simfile_version: "0.2"\nname: big\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./places.json, sha256: ${dummyHash} }\n`,
      "places.json": oversized,
    }, "Simfile"),
    new RegExp(`exceeds ${DATA_FILE_MAX_CODE_UNITS} code units`),
  );
  const chunk = "{" + " ".repeat(DATA_FILE_MAX_CODE_UNITS - 2) + "}";
  assert.throws(
    () => parseProjectWorld({
      Simfile: `simfile_version: "0.2"\nname: big-total\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./a.json, sha256: ${dummyHash} }\n  navigation: { path: ./b.json, sha256: ${dummyHash} }\n  routes: { path: ./c.json, sha256: ${dummyHash} }\n  services: { path: ./d.json, sha256: ${dummyHash} }\n  bodies: { path: ./e.json, sha256: ${dummyHash} }\n`,
      "a.json": chunk, "b.json": chunk, "c.json": chunk, "d.json": chunk, "e.json": chunk,
    }, "Simfile"),
    /combined limit/,
  );

  // Fast-path cache returns a fresh clone so caller mutations cannot corrupt subsequent reads.
  const world = largeNavigationWorld();
  const pkg = streetWorldPackage(world);
  const projectFiles: Record<string, string> = {
    "preview/Simfile": pkg.source,
    ...prefixSidecarFiles("preview/Simfile", pkg.files),
  };
  const first = parseProjectWorld(projectFiles, "preview/Simfile");
  if (first.world.places?.home) first.world.places.home.label = "Mutated";
  const second = parseProjectWorld(projectFiles, "preview/Simfile");
  assert.equal(second.world.places?.home?.label, "Home");
});

test("referencedWorldFiles enforces spec extensions and ASCII segments, blocking dotfiles like ./.env", () => {
  const digest = "0".repeat(64);
  const hostile = `simfile_version: "0.2"
name: hostile
clock: { seed: s, tick: 1s }
map: ./.env
data:
  places: { path: ./.env, sha256: ${digest} }
  navigation: { path: ./notes.txt, sha256: ${digest} }
  routes: { path: ./.hidden/routes.json, sha256: ${digest} }
  services: { path: "./\\u017f.json", sha256: ${digest} }
  bodies: { path: ./street.geojson, sha256: ${digest} }
`;
  assert.deepEqual(referencedWorldFiles(hostile), []);

  const valid = `simfile_version: "0.2"
name: ok
clock: { seed: s, tick: 1s }
map: ./maps/street.geojson
data:
  places: { path: ./places.json, sha256: ${digest} }
  routes: { path: ./data/routes.yml, sha256: ${digest} }
`;
  assert.deepEqual(referencedWorldFiles(valid), ["./maps/street.geojson", "./places.json", "./data/routes.yml"]);
});

test("worldFiles accepts spec-valid referenced sidecars and map files outside world-data/ and rejects unreferenced or reserved ones", () => {
  const placesJson = JSON.stringify({ home: { label: "Home" } });
  const routesYaml = "walk_in:\n  from: home\n  to: home\n  travel_ticks: 1\n";
  const streetGeo = JSON.stringify({ type: "FeatureCollection", features: [] });
  const simfile = `simfile_version: "0.2"
name: custom-layout
clock: { seed: s, tick: 1s }
map: ./street.geojson
data:
  places: { path: ./places.json, sha256: ${sha256Hex(placesJson)} }
  routes: { path: ./data/routes.yaml, sha256: ${sha256Hex(routesYaml)} }
`;
  const society = {
    ...demo(),
    worldFiles: {
      Simfile: simfile,
      "street.geojson": streetGeo,
      "places.json": placesJson,
      "data/routes.yaml": routesYaml,
    },
  };
  const emitted = worldFiles(society);
  assert.equal(emitted["places.json"], placesJson);
  assert.equal(emitted["data/routes.yaml"], routesYaml);
  assert.equal(emitted["street.geojson"], streetGeo);

  // Unreferenced or reserved project files must still be rejected.
  assert.throws(
    () => worldFiles({ ...society, worldFiles: { ...society.worldFiles, "stray.json": "{}" } }),
    /Unsupported world project file/,
  );
  const reservedSimfile = `simfile_version: "0.2"\nname: bad\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./noopolis.json, sha256: ${sha256Hex(placesJson)} }\n`;
  assert.throws(
    () => worldFiles({ ...demo(), worldFiles: { Simfile: reservedSimfile, "noopolis.json": placesJson } }),
    /Unsupported world project file/,
  );
});

test("parseProjectWorld caps YAML alias expansion at maxAliasCount 50 in YAML sidecars", () => {
  // 8 * 8 = 64 alias expansions: accepted by yaml's default 100, rejected by our maxAliasCount: 50 cap.
  const yamlAliases = [
    "a: &a [1, 2]",
    "b: &b [*a, *a, *a, *a, *a, *a, *a, *a]",
    "c: [*b, *b, *b, *b, *b, *b, *b, *b]",
    "",
  ].join("\n");
  const simfile = `simfile_version: "0.2"\nname: alias-cap\nclock: { seed: s, tick: 1s }\ndata:\n  places: { path: ./places.yaml, sha256: ${sha256Hex(yamlAliases)} }\n`;
  assert.throws(
    () => parseProjectWorld({ Simfile: simfile, "places.yaml": yamlAliases }, "Simfile"),
    /Excessive alias count/,
  );
});
