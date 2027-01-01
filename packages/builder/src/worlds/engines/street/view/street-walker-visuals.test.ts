import { afterEach, describe, expect, it } from "vitest";
import { cityHome, validateSociety } from "@noopolis/model";
import { athensSociety, pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { liveBodyLooks, pinLook } from "../../../core/index.ts";
import { DOT_INSTANCE_FLOATS, GROUP_MARKER_RGB, sceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { createStreetWalkers } from "./street-walkers.ts";

describe("the dots of an old city", () => {
  const dotsOf = (society: typeof pompeiiSociety): Float32Array => {
    const project = validateSociety(society()), city = cityMapScene(project, false, false), walkers = createStreetWalkers(city, project), looks = liveBodyLooks(project);
    const camera = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const { dots } = walkers.prepare({ camera, walkers: [], crowd: { at: {}, travelling: 600 }, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null, looks });
    return dots!.data.slice(0, dots!.count * DOT_INSTANCE_FLOATS);
  };
  afterEach(() => pinLook(null));

  it("wear the cloth and hair of their people in the Detailed look, and the group colours in the others", () => {
    const groups = new Set(Object.values(GROUP_MARKER_RGB).map((rgb) => [...new Float32Array(rgb)].join()));
    const colours = (data: Float32Array): number[][] => Array.from({ length: data.length / DOT_INSTANCE_FLOATS }, (_, i) => [...data.subarray(i * DOT_INSTANCE_FLOATS + 4, i * DOT_INSTANCE_FLOATS + 7)]);
    pinLook("current");
    const before = dotsOf(pompeiiSociety);
    expect(before.length).toBeGreaterThan(2000);
    for (const rgb of colours(before)) expect(groups.has(rgb.join())).toBe(true);
    pinLook("detailed");
    const after = dotsOf(pompeiiSociety);
    // Undyed and earth colours, never as bright or as strong as a mark. Only a tour guide keeps their mark.
    const worn = colours(after).filter((rgb) => !groups.has(rgb.join()));
    expect(worn.length / colours(after).length).toBeGreaterThan(.9);
    for (const [r = 0, g = 0, b = 0] of worn) { expect(r).toBeGreaterThanOrEqual(b * .8); expect(Math.max(r, g, b)).toBeLessThan(.8); }
    // Nothing but the colour changes.
    const still = (data: Float32Array): number[] => [...data].filter((_, i) => i % DOT_INSTANCE_FLOATS < 4 || i % DOT_INSTANCE_FLOATS > 6);
    expect(still(after)).toEqual(still(before));
  });

  it("stay the same dots in Athens in every look", () => {
    pinLook("current");
    const before = dotsOf(athensSociety);
    expect(before.length).toBeGreaterThan(2000);
    pinLook("detailed");
    expect(dotsOf(athensSociety)).toEqual(before);
  });
});
