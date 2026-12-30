import { afterEach, expect, test, vi } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import { cityMesh, groundDetailedFragmentShader } from "../../../shared/three/index.ts";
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
  expect(patched).toContain("if(nightGlow>0.&&code!=1.)lit=squareSpill(lit,c,onSquare(p),nightGlow,lamp.x);");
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

test("streets whose code does not load draw as the map has them, after a second try", async () => {
  vi.resetModules();
  let tries = 0;
  vi.doMock("./city-survey-draw.ts", () => { tries++; throw new Error("offline"); });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const core = await import("../../../core/index.ts"), survey = await import("./city-survey.ts");
  core.setRenderLook("detailed");
  expect(survey.surveyPending("berlin", 3, 4)).toBe(true);
  await survey.loadSurveyDrawing();
  expect([tries, survey.surveyPending("berlin", 3, 4), survey.surveyed("berlin", 3, 4)]).toEqual([2, false, undefined]);
  expect(warn).toHaveBeenCalledOnce();
  vi.doUnmock("./city-survey-draw.ts");
});

test("a car model that does not load leaves only its own cars out", async () => {
  vi.resetModules();
  vi.doMock("#body-models", async (original) => {
    const files = await original<{ loadModelFile: (path: string) => Promise<Uint8Array> }>();
    return { ...files, loadModelFile: (path: string) => path.includes("compact-hatchback") ? Promise.reject(new Error("offline")) : files.loadModelFile(path) };
  });
  const { loadParkedVehicles, drawParkedCar } = await import("./city-survey-vehicles.ts"), { BackdropSink } = await import("./city-backdrop-sink.ts");
  const { PARKED_CARS } = await import("../layout/city-map-survey.ts");
  await loadParkedVehicles();
  const drawn = PARKED_CARS.map((_, detail) => {
    const sink = new BackdropSink(16, "berlin");
    drawParkedCar(sink, { kind: "car", at: [0, 0], yaw: 0, detail });
    return sink.props.length;
  });
  expect(drawn).toEqual(PARKED_CARS.map(({ model }) => model === "compact-hatchback" ? 0 : 1));
  vi.doUnmock("#body-models");
});
