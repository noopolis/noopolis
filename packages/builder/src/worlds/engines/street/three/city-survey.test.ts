import { afterEach, expect, test, vi } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import { groundDetailedFragmentShader } from "../../../shared/three/ground-shader.ts";
import { surveyed, surveyGroundPatch, surveyPending, surveyStep } from "./city-survey.ts";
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
