import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { engineModule } from "../live/live-engine.ts";
import type { LiveSession, LiveStep } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";
import { prepareSession } from "../live/session-compile.ts";

interface Engine {
  createSession(input: SessionInput, wasmCore?: boolean): LiveSession;
  recordedTick(step: LiveStep): string;
}

const dir = await mkdtemp(join(tmpdir(), "noopolis-wasm-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = join(dir, "engine.mjs");
await writeFile(moduleFile, engineModule());
const { createSession, recordedTick } = (await import(pathToFileURL(moduleFile).href)) as Engine;

for (const city of ["amsterdam", "berlin", "paris"]) {
  // A whole-city run, nightly and one file at a time: Paris takes up to seven minutes on a busy runner.
  test(`${city} records identical morning rush hours with Wasm and JS`, { timeout: 600_000 }, () => {
    const rushStart = 7 * 60 + 30;
    const project = validateSociety(registryDocument("society/" + city));
    project.liveSession = { ...project.liveSession, startMinute: rushStart - 30 };
    const { input, error } = prepareSession(project);
    assert.ok(input?.minutesPerTick, error);
    assert.equal(input.settings.startMinute, rushStart - 30);
    input.settings.ticks = Math.ceil((rushStart + 60 - input.settings.startMinute) / input.minutesPerTick);
    const wasm = createSession(input);
    const js = createSession(input, false);
    assert.equal(wasm.wasmCoreActive, true);
    assert.equal(js.wasmCoreActive, false);
    let waited = false;
    while (!wasm.done) {
      const current = wasm.step();
      const withWasm = recordedTick(current);
      const withJs = recordedTick(js.step());
      assert.ok(withWasm === withJs, `${city} recording differs at tick ${current.frame.tick}`);
      waited ||= current.sample.bodies?.some(body => body.waiting === true) ?? false;
    }
    assert.equal(js.done, true);
    assert.equal(wasm.wasmCoreActive, true, "Wasm stayed active through the whole run");
    assert.ok(waited, "at least one vehicle waits during rush hour");
  });
}
