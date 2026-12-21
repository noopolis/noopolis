import assert from "node:assert/strict";
import { test } from "vitest";
import { steppedZoom, wheelZoomStep, zoomReadout } from "./zoom.ts";

const wheel = (scale: number, deltaY: number, deltaMode = 0, ctrlKey = false): number =>
  scale + wheelZoomStep(scale, { deltaY, deltaMode, ctrlKey }, 800);
const near = (value: number, expected: number): void => assert.ok(Math.abs(value - expected) < 1e-10, `${value} differs from ${expected}`);

test("fine scroll distances accumulate even below one percent, independent of event count", () => {
  let scale = 0.7;
  for (let i = 0; i < 100; i++) scale = wheel(scale, -1);
  near(scale, wheel(0.7, -100));
  near(scale, 0.7 * 1.04);
  near(wheel(scale, 100), 0.7);
  assert.ok(wheel(1, 1) < 1 && wheel(1, 1) > 0.999);
  assert.equal(wheel(1, 0), 1);
});

test("line and page scrolling use distance units and a large event has a bounded effect", () => {
  near(wheel(1, 3, 1), wheel(1, 48));
  near(wheel(1, 0.1, 2), wheel(1, 80));
  near(wheel(1, -1000), 1.05);
  near(wheel(1.05, 1, 2), 1);
});

test("pinching uses fractional steps and respects the same maximum change", () => {
  const pinch = wheel(1, -1, 0, true);
  assert.ok(pinch > wheel(1, -1) && pinch < 1.01);
  near(wheel(pinch, 1, 0, true), 1);
  near(wheel(1, -200, 0, true), 1.05);
});

test("a press in and a press out are the same even step at every distance", () => {
  for (const zoom of [0.5, 1, 7.3, 117]) {
    near(steppedZoom(zoom, 0.15), zoom * 2);
    near(steppedZoom(steppedZoom(zoom, 0.15), -0.15), zoom);
  }
  assert.equal(steppedZoom(3, 0), 3);
});

test("the zoom reads as how wide the view is, in metres or kilometres", () => {
  assert.deepEqual(zoomReadout(4321, 1), { text: "4.3 km", title: "The view is about 4.3 km across. Press to see the whole place.", level: "100" });
  assert.equal(zoomReadout(456, 9.4).text, "460 m");
  assert.equal(zoomReadout(37.2, 117).text, "37 m");
  assert.equal(zoomReadout(999.4, 2).text, "1 km", "rounding up to a thousand metres reads as a kilometre");
  assert.equal(zoomReadout(23456, 0.5).text, "23 km");
  assert.equal(zoomReadout(37.2, 117).level, "11700");
});
