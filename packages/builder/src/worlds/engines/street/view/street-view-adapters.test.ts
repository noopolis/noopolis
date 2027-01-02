import { describe, expect, it } from "vitest";
import { actorPose, captureEyeCamera } from "./street-view-adapters.ts";

describe("captureEyeCamera", () => {
  const pompeiiBounds = [-276, 274, -155, 154] as const;

  it("extends far plane to cover the entire city on elevated and city-zoom views", () => {
    // Pompeii city pose: 330 m (137.5 u) above SE terrain, outside map bounds.
    const cityCam = captureEyeCamera([76.49, 146.3, 262.49], 0.838, 0.38, 55, 1600, 1000, pompeiiBounds, 12, () => 8.8);
    expect(cityCam.perspective!.far).toBeGreaterThan(566);
    expect(cityCam.perspective!.near).toBeGreaterThan(0.5);
    const farCorner = cityCam.project([-276, 0, -155]);
    expect(Number.isFinite(farCorner.x)).toBe(true);
    expect(Number.isFinite(farCorner.y)).toBe(true);

    // Horizon 120 m view facing east across Pompeii.
    const hzCam = captureEyeCamera([-125, 60.8, 80], -Math.PI / 2, 0.05, 62, 1600, 1000, pompeiiBounds, 12, () => 10.8);
    expect(hzCam.perspective!.far).toBeGreaterThan(460);

    // Block view 60 m up.
    const blockCam = captureEyeCamera([-81.85, 34.9, 120.83], 0.829, 0.42, 55, 1600, 1000, pompeiiBounds, 12, () => 9.9);
    expect(blockCam.perspective!.far).toBeGreaterThan(450);

    // Amsterdam city pose covers wider bounds cleanly.
    const amsBounds = [-541, 993, -575, 721] as const;
    const amsCity = captureEyeCamera([193.02, 137.5, 189.47], 0.838, 0.38, 55, 1600, 1000, amsBounds, 12);
    expect(amsCity.perspective!.far).toBeGreaterThan(1115);
  });

  it("keeps street-level views at the default 240-unit far plane and tight near plane", () => {
    const streetCam = captureEyeCamera([-122.68, 11.5, 96.66], 0.4, -0.02, 62, 1600, 1000, pompeiiBounds, 12, () => 10.8);
    expect(streetCam.perspective!.far).toBe(240);
    expect(streetCam.perspective!.near).toBe(0.08);
  });
});

it("only an awake reclining actor can still show speech while in the bed pose", () => {
  const pose = { posture: "sleeping", rest: { kind: "bed" } };
  expect(actorPose(pose)?.awake).toBeUndefined();
  expect(actorPose({ ...pose, rest: { ...pose.rest, awake: true } })?.awake).toBe(true);
});
