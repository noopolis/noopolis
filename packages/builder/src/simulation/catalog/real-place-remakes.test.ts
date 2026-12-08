// The four presets remade as real places (Midtown Manhattan, Times Square, Zehlendorf and the NDSM wharf): each lies
// on its real map, compiles to a Simfile under 1 MB with no warnings, and plays through the morning commute in the
// browser engine with residents riding the city's real lines.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import { MAX_WORLD_UTF8_BYTES, compileProject, sceneLayout, utf8ByteLength, validateSociety } from "@noopolis/model";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

interface Engine { createSession(input: SessionInput): LiveSession }

const REMAKES = [
  { ref: "society/new-york", name: "Midtown Manhattan, New York", layout: "new-york", modes: ["subway", "bus"] },
  { ref: "society/new-york-times-square", name: "Times Square, New York", layout: "new-york", modes: ["subway", "bus"] },
  { ref: "society/berlin-zehlendorf", name: "Zehlendorf, Berlin", layout: "berlin-zehlendorf", modes: ["train", "bus"] },
  { ref: "society/amsterdam-ndsm", name: "NDSM Wharf, Amsterdam", layout: "amsterdam-ndsm", modes: ["ferry"] },
] as const;

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-remakes-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

for (const remake of REMAKES)
  test(remake.name + " lies on its real map, compiles under 1 MB and plays its morning commute", { timeout: 120_000 }, () => {
    const project = validateSociety(registryDocument(remake.ref));
    assert.equal(project.name, remake.name);
    assert.equal(sceneLayout(project), remake.layout);
    const lines = project.liveSession?.publicTransport?.lines ?? [];
    for (const mode of remake.modes) assert.ok(lines.some((line) => line.mode === mode), remake.name + " runs " + mode);

    const files = compileProject(project, liveSessionFiles);
    const simfile = String(files["preview/Simfile"]);
    assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, utf8ByteLength(simfile) + " bytes");
    const session = createSession(sessionInput(files));
    assert.deepEqual(session.warnings, []);
    let riders = 0;
    // Times Square opens at 09:00, after the first wave, so its riders board later in the morning.
    // A crowd that runs as flows rides as passengers on the line's vehicles rather than as transit rows of its own.
    for (let tick = 0; tick <= 1500 && riders === 0; tick++) {
      const { transit, bodies } = session.step().sample;
      riders = transit.filter((t) => !!t.service).length
        + (bodies ?? []).reduce((sum, body) => sum + (body.service ? body.passengers?.length ?? 0 : 0), 0);
    }
    assert.ok(riders > 0, remake.name + " residents ride its lines");
  });
