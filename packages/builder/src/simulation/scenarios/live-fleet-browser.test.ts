// Browser, downloaded and native sessions agree, frame for frame, on cars at a crossing and a circulating bus.
import { test } from "vitest";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "yaml";
import type { ProjectFiles } from "@noopolis/model";
import { liveChecks } from "../export/index.ts";
import { sessionInput } from "../live/live-input.ts";
import { engineSource } from "../live/live-engine.ts";
import type { SimEvent } from "../live/live-types.ts";
import { launchChrome } from "../../../scripts/chrome-driver.ts";

import { at, found, crossingFiles, serviceFiles, type Observation } from "./live-fleet-test-support.ts";

type Verify = (rows: Observation[]) => void;
const agreements: [string, () => ProjectFiles, Verify][] = [
  ["conflicting private cars", crossingFiles, rows => assert.ok(rows.some(row => found(row.vehicles).some(car => car.waiting)))],
  ["a circulating service and its riders", serviceFiles, rows => {
    assert.equal(at(at(rows, -1).vehicles, 0).lap, 2);
    assert.equal(rows.flatMap(row => row.events).filter(e => e.kind === "service.boarded").length, 2);
  }],
];
for (const [name, build, verify] of agreements) test("browser, downloaded and native sessions agree on " + name, {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 40000,
}, async t => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const files = build(), input = sessionInput(files);
  const bytes = await page.evaluate(({ input, source }) => new Promise<number[]>((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const worker = new Worker(url);
    const recording: number[] = [];
    worker.onmessage = ({ data }: MessageEvent<{ type: string; bytes?: Uint8Array; message?: string }>) => {
      if (data.bytes) for (const byte of data.bytes) recording.push(byte);
      else if (data.type === "complete" || data.type === "error") {
        worker.terminate(); URL.revokeObjectURL(url);
        if (data.type === "error") reject(Error(data.message)); else resolve(recording);
      }
    };
    worker.onerror = event => { worker.terminate(); URL.revokeObjectURL(url); reject(Error(event.message)); };
    worker.postMessage({ type: "record", input });
  }), { input, source: engineSource() });
  const rows = strFromU8(unzipSync(Uint8Array.from(bytes))["noopolis/session.jsonl"]!);
  const services = (parse(input.world) as { services?: Record<string, { mode?: string }> }).services;
  if (Object.values(services || {}).some(line => line.mode === "bus")) {
    const replay = await page.evaluate(async ({ input, source }) => {
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      const worker = new Worker(url);
      const request = (command: object) => new Promise<{ tick: number; loop: number }>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<{ type: string; frame: { tick: number; loop: number }; message?: string }>) =>
          data.type === "frame" ? resolve(data.frame) : reject(Error(data.message));
        worker.onerror = e => reject(Error(e.message));
        worker.postMessage(command);
      });
      try {
        const first = await request({ type: "open", input });
        let unsolicited = 0;
        worker.onmessage = () => unsolicited++;
        await new Promise(resolve => setTimeout(resolve, 700));
        const next = await request({ type: "step" });
        const restart = await request({ type: "restart" });
        const loop = await request({ type: "loop" });
        return { unsolicited, nextTick: next.tick, first, restart, loop };
      } finally { worker.terminate(); URL.revokeObjectURL(url); }
    }, { input, source: engineSource() });
    assert.equal(replay.unsolicited, 0);
    assert.equal(replay.nextTick, replay.first.tick + 1);
    assert.deepEqual(replay.restart, replay.first);
    assert.deepEqual(replay.loop, { ...replay.first, loop: 1 });
  }
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-driving-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const settings = files["live-session.json"];
  for (const [file, contents] of Object.entries({ ...files, ...liveChecks(typeof settings === "string" ? settings : undefined) })) {
    const dest = path.join(dir, file);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, contents);
  }
  const run = (...args: string[]) => promisify(execFile)(process.execPath, args, { cwd: dir });
  await run("preview/play.mjs", "--verify", "--record", "--acts");
  assert.equal(await readFile(path.join(dir, "session.jsonl"), "utf8"), rows);
  const observations = rows.trim().split("\n").map(line => JSON.parse(line) as Observation);
  verify(observations);
  if (process.env.NOOPOLIS_LIVE_SPAWNFILE && process.env.NOOPOLIS_LIVE_SIMFILE) {
    await run(process.env.NOOPOLIS_LIVE_SPAWNFILE, "compile", ".", "--out", "cast");
    await run(process.env.NOOPOLIS_LIVE_SIMFILE, "run", input.settings.world, "--local", "--ticks", String(input.settings.ticks),
      "--run-id", "noopolis-live", "--acts", "session-acts.json", "--spawnfile-report", "cast/spawnfile-report.json", "--out", "native");
    const native = JSON.parse(await readFile(path.join(dir, "native", "telemetry.json"), "utf8")) as { samples: unknown };
    assert.deepEqual(native.samples, observations.map(row => row.sample));
    const nativeLedger = (await readFile(path.join(dir, "native", "ledger.jsonl"), "utf8")).trim().split("\n").map(row => JSON.parse(row) as SimEvent);
    assert.deepEqual(nativeLedger.filter(e => e.kind.startsWith("service.")), observations.flatMap(row => row.events.filter(e => e.kind.startsWith("service."))));
  }
});
