import { afterEach, expect, test, vi } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import { cityMesh } from "../../../shared/three/index.ts";
import { groundDetailedFragmentShader } from "../../../shared/three/ground-shader.ts";
import { meteredGround, surveyed, surveyGroundPatch, surveyPending, surveyStep, withoutSurveyedStops } from "./city-survey.ts";
import { paintOf } from "./city-survey-vehicles.ts";
import { surveyGround, SurveySurface } from "./city-survey-paving.ts";

afterEach(() => { setRenderLook("current"); vi.unstubAllGlobals(); });

test("other looks and other cities ask for no survey and draw as before", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  setRenderLook("current");
  expect(surveyPending("berlin", 3, 4)).toBe(false);
  setRenderLook("detailed");
  expect(surveyPending("amsterdam", 3, 4)).toBe(false);
  for (const city of ["amsterdam", "berlin"]) {
    expect(surveyed(city, 3, 4)).toBeUndefined();
    expect(surveyGroundPatch(city)).toBeUndefined();
    expect([...surveyStep(city, "walkShift", 10, 10)]).toEqual([0, 0]);
    expect(meteredGround(city, .3)).toBe(.3);
    expect(withoutSurveyedStops(city, cityMesh(), undefined)).toBeUndefined();
  }
  expect(fetch).not.toHaveBeenCalled();
});

test("the surveyed paving finds every place it changes in the detailed ground shader", () => {
  const patched = surveyGround(groundDetailedFragmentShader);
  expect(patched).toContain("surveyPaving(c,u,p,px,grain,surfN,surfRough)");
  expect(() => surveyGround(patched.replace("void main", "void other"))).toThrow(/no longer holds/);
  // Surveyed codes lie past the shader's own.
  expect(Math.min(...Object.values(SurveySurface))).toBeGreaterThan(23);
});

test("parked cars take the paints of the city's register", () => {
  const seen = new Map<string, number>();
  for (let i = 0; i < 1000; i++) { const paint = paintOf(i / 1000); seen.set(paint, (seen.get(paint) ?? 0) + 1); }
  expect(seen.get("#1b1d1f")! + seen.get("#212325")!).toBeCloseTo(270, -1);
  expect(seen.get("#bcbdb9")).toBeCloseTo(190, -1);
  expect(paintOf(.9999)).toBe("#6b3315");
});
