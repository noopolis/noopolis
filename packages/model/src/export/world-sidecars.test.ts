import { test } from "vitest";
import assert from "node:assert/strict";
import { parse } from "yaml";
import type { SimWorld } from "../project/simfile.ts";
import { MAX_WORLD_UTF8_BYTES, utf8ByteLength } from "./street-world-source.ts";
import {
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
