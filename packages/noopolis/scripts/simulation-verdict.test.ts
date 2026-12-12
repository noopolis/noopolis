import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { test } from "vitest";
import { changedShare, decodePng, variety, type Image } from "./png-stats.ts";
import { judge, type Evidence } from "./simulation-verdict.ts";

// A PNG of `width` by `height` whose pixel (x, y) is `paint(x, y)`, encoded as Chrome writes them (RGBA, filter 0).
function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number]): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [r, g, b] = paint(x, y), i = y * (width * 4 + 1) + 1 + x * 4;
    raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = 255;
  }
  const chunk = (type: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length);
    head.write(type, 4, "latin1");
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const scene = (shift: number): Image => decodePng(png(64, 48, (x, y) => [(x * 4 + shift) % 256, (y * 5) % 256, ((x ^ y) * 9) % 256]));
const blank = decodePng(png(64, 48, () => [12, 14, 20]));

const people = ["mara", "julian", "ines"];
const acts = (act: string): Record<string, string> => Object.fromEntries(people.map((p) => [p, act]));
// Everything a passing run of the applause scene shows.
function good(): Evidence {
  const before = scene(0), event = scene(40);
  return {
    project: { expected: "evening", loaded: "evening", residents: 3, expectedResidents: 3 },
    canvas: { width: 1280, height: 640 },
    frames: { before: variety(before), event: variety(event), changed: changedShare(before, event) },
    ticks: { requested: [1, 4, 8], shown: [1, 4, 8], clocks: ["20:59", "21:02", "21:06"], expectedClocks: ["20:59", "21:02", "21:06"] },
    event: { act: "applaud", people, at: "21:02" },
    samples: { before: acts("read"), during: acts("applaud"), after: {} },
    close: { acts: acts("applaud"), pixels: Object.fromEntries(people.map((p) => [p, 120])),
      at: { mara: [0, 0, 0], julian: [0.6, 0, 0], ines: [-0.6, 0, 0] } },
    errors: { console: [], page: [], requests: [], http: [], contextLost: 0 },
  };
}
const failed = (evidence: Evidence): string[] => judge(evidence).filter((c) => !c.pass).map((c) => c.name);

test("a run that shows the requested event passes every check", () => {
  assert.deepEqual(failed(good()), []);
});

test("a blank canvas fails", () => {
  const e = good();
  e.frames = { before: variety(blank), event: variety(blank), changed: changedShare(blank, blank) };
  assert.ok(failed(e).includes("scene drawn"), failed(e).join());
  assert.ok(failed(e).includes("scene changed"));
});

test("a frozen clock fails", () => {
  const e = good();
  e.ticks.shown = [1, 1, 1];
  e.ticks.clocks = ["20:59", "20:59", "20:59"];
  assert.ok(failed(e).includes("clock advanced"), failed(e).join());
});

test("the wrong event fails: someone else's act, the right act at the wrong time, or neighbours only", () => {
  const wave = good();
  wave.samples.during = acts("window");
  assert.ok(failed(wave).includes("event shown"), failed(wave).join());
  const early = good();
  early.samples.before = acts("applaud");
  assert.ok(failed(early).includes("quiet before and after"));
  const missing = good();
  missing.samples.during = { mara: "applaud", julian: "applaud" };
  assert.ok(failed(missing).includes("event shown"));
});

test("a console error fails, as do page errors, failed requests, HTTP errors and a lost WebGL context", () => {
  for (const key of ["console", "page", "requests", "http"] as const) {
    const e = good();
    e.errors[key] = ["boom"];
    assert.ok(failed(e).includes("no errors"), key);
  }
  const lost = good();
  lost.errors.contextLost = 1;
  assert.ok(failed(lost).includes("no errors"));
});

test("the wrong project or a missing resident fails", () => {
  const other = good();
  other.project.loaded = "other";
  assert.ok(failed(other).includes("project loaded"));
  const fewer = good();
  fewer.project.residents = 2;
  assert.ok(failed(fewer).includes("project loaded"));
});

test("residents too small to see their hands fail, even when they are drawn doing the act", () => {
  const far = good();
  far.close.pixels = { mara: 40, julian: 120, ines: 120 };
  assert.ok(failed(far).includes("act legible"), failed(far).join());
  const away = good();
  away.close.acts = { mara: "applaud", julian: "applaud" };
  assert.ok(failed(away).includes("act legible"));
});

test("residents drawn on one spot fail: one hides the other whatever the camera", () => {
  const stacked = good();
  stacked.close.at = { mara: [0, 0, 0], julian: [0.6, 0, 0], ines: [0, 0, 0] };
  assert.ok(failed(stacked).includes("act legible"), failed(stacked).join());
});
