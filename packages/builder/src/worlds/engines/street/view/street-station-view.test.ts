import assert from "node:assert/strict";
import { test } from "vitest";
import { eyeCamera, type SceneCamera } from "../../../shared/layout/index.ts";
import type { CameraFlight } from "../../../shared/view/index.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { frameStreetLandmark } from "./street-station-view.ts";
import type { StreetUi } from "./street-view-types.ts";

test("a flight to a landmark from a street-level eye sets off from the sky camera, never from the eye", () => {
  const city = { bounds: [-100, 100, -100, 100], height: 40, residentScale: 1 } as unknown as DrawnStreetScene;
  const ui = { yaw: .4, tilt: .9, zoom: 1, orbitPan: { x: 0, y: 0 }, cityPlan: false } as StreetUi;
  const space = { clientWidth: 1380, clientHeight: 852 } as HTMLElement;
  const flights: SceneCamera[] = [];
  const flight = { flyTo: (_state: unknown, from: SceneCamera) => { flights.push(from); return {}; } } as unknown as CameraFlight;
  // The street-level eye a shot had the camera at when the tour turned to a stop with no platform.
  const eye = eyeCamera([10, 1, 10], 1.2, .1, 50, 1380, 852);
  frameStreetLandmark({ at: [20, 0, 30], span: 6 }, city, space, ui, eye, flight, () => {});
  const from = flights[0];
  assert.ok(from && !from.perspective, "an axis camera in the sky");
  assert.ok([from.scale, from.ox, from.oy, ...from.center].every(Number.isFinite), "every number in it real");
});
