// Tests the Classical Athens (c. 400 BC) society: historical roles, daily rhythms (dawn fountain house
// water-fetching, dawn Pnyx assembly, morning Agora market, afternoon palaistra, evening symposia,
// Scythian archer sweeps), zero compile warnings and Simfile under 1 MB.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import { MAX_WORLD_UTF8_BYTES, compileProject, parseWorldSource, utf8ByteLength, validateSociety, type SimWorld } from "@noopolis/model";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";
import { athensPlaces } from "./athens-places.ts";
import { athensHouseholds } from "./athens-residents.ts";
import { athensSociety } from "./athens-society.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-athens-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

test("Classical Athens validates with attested roles and hour-by-hour Athenian routines", () => {
  const society = validateSociety(athensSociety());
  assert.equal(society.id, "athens");
  assert.equal(society.districts?.length, 4);
  assert.equal(athensHouseholds.length, 14);
  assert.equal(athensPlaces.length, 24);
  assert.ok(society.people.length >= 40);

  const trips = society.people.flatMap((p) => p.trips ?? []);
  assert.ok(trips.some((t) => t.to === "enneakrounos" && t.departure < "07:00"), "dawn water-fetching at Enneakrounos");
  assert.ok(trips.some((t) => t.to === "pnyx" && t.departure < "07:30"), "dawn assembly on the Pnyx");
  assert.ok(trips.some((t) => t.to === "agora-square" && t.departure >= "07:00" && t.departure <= "11:00"), "morning Agora market");
  assert.ok(trips.some((t) => t.to === "palaistra" && t.departure >= "13:30" && t.departure <= "16:00"), "afternoon palaistra");
  assert.ok(trips.some((t) => t.id === "symposium-out" && t.departure >= "18:30"), "evening symposia at host oikoi");
  assert.ok(society.people.some((p) => /Scythian archer/i.test(p.role)), "Scythian archers present");
  assert.ok(society.people.some((p) => /Metic/i.test(p.role)), "metics present");
  assert.ok(society.people.some((p) => /Enslaved|Public slave/i.test(p.role)), "enslaved workers present");
  assert.ok(society.people.some((p) => /Priestess/i.test(p.role)), "priestess of Athena Polias present");
});

test("Classical Athens compiles to a Simfile under 1 MB with real gate anchors and active morning crowds", { timeout: 120000 }, () => {
  const society = validateSociety({ ...athensSociety(), liveSession: { simSecondsPerTick: 15, startMinute: 420 } });
  const files = compileProject(society, liveSessionFiles);
  const rawSession = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
  assert.ok(rawSession, "live-session.json emitted");
  const meta = JSON.parse(String(rawSession)) as { world: string; warnings: string[]; ticks: number; startMinute: number };
  assert.deepEqual(meta.warnings, []);
  const input = sessionInput(files);
  const bytes = utf8ByteLength(input.world);
  assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, `Simfile ${bytes} B exceeds ${MAX_WORLD_UTF8_BYTES} B`);

  const world = parseWorldSource(input.world, input.worldFiles) as SimWorld;
  const gatePlaces = Object.keys(world.places ?? {}).filter((id) => id.startsWith("map-gate-"));
  assert.ok(gatePlaces.length >= 2, "Dipylon and Sacred gates bound as map-gate places");
  const visitorHome = world.cohorts?.["deme-farmers"]?.anchors?.["home"];
  const visitorPlaces = Array.isArray(visitorHome) ? visitorHome : Object.keys(visitorHome ?? {});
  assert.ok(visitorPlaces.length > 0 && visitorPlaces.every((id) => id.startsWith("map-gate-")),
    `attica-visitors anchored at real city gates (got ${visitorPlaces.join(", ")})`);

  const session = createSession(input);
  assert.deepEqual(session.warnings, []);
  const namedIds = new Set(society.people.map((p) => p.id));
  const samples = new Map<number, { crowd: number; named: number }>();
  for (let tick = 0; tick <= 3500; tick++) {
    const step = session.step();
    const minute = Math.round(step.sample.variables["local_minute"] ?? 0);
    if ((minute === 480 || minute === 570 || minute === 660) && !samples.has(minute)) {
      const crowd = step.frame.crowd?.travelling ?? 0;
      const named = step.sample.transit.filter((t) => namedIds.has(t.agent)).length;
      samples.set(minute, { crowd, named });
    }
    if (samples.size === 3) break;
  }
  for (const [minute, label] of [[480, "08:00"], [570, "09:30"], [660, "11:00"]] as const) {
    const sample = samples.get(minute);
    assert.ok(sample, `sampled Athens at ${label}`);
    console.log(`Athens ${label}: crowd moving=${sample.crowd}, named moving=${sample.named}/${namedIds.size}`);
    assert.ok(sample.crowd >= 80, `expected active crowd at ${label}, got ${sample.crowd}`);
    assert.ok(sample.named >= 6, `expected active named residents at ${label}, got ${sample.named}`);
  }
});
