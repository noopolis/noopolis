// Chrome worker: 20k spaced people against 100k link counts, interleaved.
import assert from "node:assert/strict";
import { test } from "vitest";
import { driver, launchChrome } from "./chrome-driver.ts";

const workerSource = `
const stepSpaced = (offsets, speed, spacing, length) => {
  const lead = Math.min(speed, Math.max(0, length - offsets[0]));
  offsets[0] += lead;
  for (let i = 1; i < offsets.length; i++) {
    const room = offsets[i - 1] - spacing - offsets[i];
    offsets[i] += Math.min(speed, Math.max(0, room));
  }
};
const full = (n) => {
  const offsets = new Float64Array(n);
  const t0 = performance.now();
  for (let tick = 0; tick < 8; tick++) stepSpaced(offsets, 1.2, 0.8, 400);
  return (performance.now() - t0) / 8;
};
const flows = (people, packets) => {
  const each = Math.floor(people / packets);
  const offset = new Float64Array(packets);
  const t0 = performance.now();
  for (let tick = 0; tick < 8; tick++) {
    for (let i = 0; i < packets; i++) offset[i] += 1.2;
  }
  return (performance.now() - t0) / 8;
};
self.onmessage = () => {
  const runs = [];
  for (let i = 0; i < 3; i++) {
    runs.push({ full: full(20000), flows: flows(100000, 800) });
  }
  self.postMessage(runs);
};
`;

test("Chrome worker: Amsterdam-scale 20k spacing versus 100k flows", { skip: !driver, timeout: 120000 }, async () => {
  const browser = await launchChrome();
  const page = await browser.newPage();
  const runs = await page.evaluate(async (source) => {
    const blob = new Blob([source], { type: "text/javascript" });
    const worker = new Worker(URL.createObjectURL(blob));
    const result = await new Promise<{ full: number; flows: number }[]>((resolve, reject) => {
      worker.onmessage = (event) => resolve(event.data as { full: number; flows: number }[]);
      worker.onerror = () => reject(new Error("worker failed"));
      worker.postMessage("go");
    });
    worker.terminate();
    return result;
  }, workerSource);
  await browser.close();
  const full = runs.reduce((sum, run) => sum + run.full, 0) / runs.length;
  const flow = runs.reduce((sum, run) => sum + run.flows, 0) / runs.length;
  console.log(runs.map((run) => `full20k=${run.full.toFixed(3)} flow100k=${run.flows.toFixed(3)}`).join(" "));
  assert.ok(flow <= full, `100k flows ${flow.toFixed(2)} ms should be no slower than 20k spacing ${full.toFixed(2)} ms`);
});
