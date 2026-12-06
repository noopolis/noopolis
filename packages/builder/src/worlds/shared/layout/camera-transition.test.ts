import assert from "node:assert/strict";
import { test } from "vitest";
import { cutVeil, flyZoom, planCameraTransition } from "./camera-transition.ts";

test("far target while zoomed in plans a 1 to 2 s fly-to arc that zooms out below both endpoints", () => {
  const nearHop = planCameraTransition({
    fromScale: 30, toScale: 30, dx: 30 * 50, dy: 0, viewportWidth: 1280, viewportHeight: 800, minScale: 1.4, mode: "fly",
  });
  const farHop = planCameraTransition({
    fromScale: 30, toScale: 30, dx: 30 * 280, dy: 30 * 120, viewportWidth: 1280, viewportHeight: 800, minScale: 1.4, mode: "fly",
  });
  assert.equal(nearHop.kind, "fly");
  assert.equal(farHop.kind, "fly");
  assert.ok(nearHop.durationMs >= 1000 && nearHop.durationMs <= 2000, String(nearHop.durationMs));
  assert.ok(farHop.durationMs >= 1000 && farHop.durationMs <= 2000, String(farHop.durationMs));
  assert.ok(farHop.durationMs > nearHop.durationMs, "longer travel takes longer");
  assert.ok(farHop.cruiseScale < 30 && farHop.cruiseScale >= 1.4 * 0.9 - 1e-6);
  assert.ok(farHop.arcDepth > nearHop.arcDepth);
});

test("nearby target or overview-to-target move glides smoothly without zooming out", () => {
  const nearby = planCameraTransition({
    fromScale: 30, toScale: 30, dx: 30 * 12, dy: 30 * 8, viewportWidth: 1280, viewportHeight: 800, minScale: 1.4, mode: "fly",
  });
  assert.equal(nearby.kind, "glide");
  assert.equal(nearby.arcDepth, 0);
  assert.ok(nearby.durationMs >= 640 && nearby.durationMs <= 1100, String(nearby.durationMs));

  const overview = planCameraTransition({
    fromScale: 1.4, toScale: 30, dx: 1.4 * 220, dy: 0, viewportWidth: 1280, viewportHeight: 800, minScale: 1.4, mode: "fly",
  });
  assert.equal(overview.kind, "glide");
  assert.equal(overview.arcDepth, 0);
});

test("cut mode fades briefly normally and completes instantly under reduced motion", () => {
  const fade = planCameraTransition({
    fromScale: 30, toScale: 30, dx: 9000, dy: 0, viewportWidth: 1280, viewportHeight: 800, mode: "cut", reducedMotion: false,
  });
  assert.equal(fade.kind, "cut");
  assert.ok(fade.durationMs > 0 && fade.durationMs <= 400);
  assert.equal(fade.arcDepth, 0);

  const instant = planCameraTransition({
    fromScale: 30, toScale: 30, dx: 9000, dy: 0, viewportWidth: 1280, viewportHeight: 800, mode: "cut", reducedMotion: true,
  });
  assert.equal(instant.kind, "cut");
  assert.equal(instant.durationMs, 0);
});

test("flyZoom matches endpoints exactly and dips to cruiseScale at midpoint", () => {
  const initial = 20, final = 20, cruise = 2;
  const arcDepth = Math.log(Math.sqrt(initial * final) / cruise);
  assert.equal(flyZoom(initial, final, arcDepth, 0), initial);
  assert.equal(flyZoom(initial, final, arcDepth, 1), final);
  assert.ok(Math.abs(flyZoom(initial, final, arcDepth, 0.5) - cruise) < 1e-6);
  assert.ok(flyZoom(initial, final, arcDepth, 0.25) < initial);
  assert.ok(flyZoom(initial, final, arcDepth, 0.75) < final);
});

test("cutVeil fades out before midpoint, swaps camera at midpoint, and fades cleanly back in", () => {
  assert.deepEqual(cutVeil(0), { opacity: 0, swapped: false });
  const beforeSwap = cutVeil(0.3);
  assert.equal(beforeSwap.swapped, false);
  assert.ok(beforeSwap.opacity > 0.5);
  const atSwap = cutVeil(0.46);
  assert.equal(atSwap.swapped, true);
  assert.ok(atSwap.opacity > 0.85);
  const fadingIn = cutVeil(0.75);
  assert.equal(fadingIn.swapped, true);
  assert.ok(fadingIn.opacity > 0 && fadingIn.opacity < atSwap.opacity);
  assert.deepEqual(cutVeil(1), { opacity: 0, swapped: true });
});
