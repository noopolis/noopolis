// The new body of the Colosseum: only the Detailed look of Rome has it, its awning goes by the day and by a visitor's order.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { eyeCamera } from "../../../shared/layout/index.ts";
import { layersSig } from "../../../shared/three/scene-renderer-parts.ts";
import { FURLED, SPREAD } from "../layout/colosseum-awning.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { awningCrew, awningDue, STEP_MS, type AwningMoment } from "./colosseum-awning-crew.ts";
import { colosseumDraw, colosseumPeople, colosseumStands, loadColosseum, type ColosseumScene } from "./colosseum.ts";

const clear = { sun: 1, rain: 0, wind: .2 }, sun = [0, .6, .8] as const, noon: AwningMoment = { minute: 720, weather: clear, sun };
afterEach(() => { pinLook(null); });

describe("the awning", () => {
  it("is out on a dry, calm day of the games and in by night, in rain and in strong wind", () => {
    expect(awningDue(noon)).toBe(true);
    for (const other of [{ minute: 300 }, { minute: 1100 }, { sun: undefined }, { weather: { ...clear, rain: .6 } }, { weather: { ...clear, wind: .9 } }]) expect(awningDue({ ...noon, ...other })).toBe(false);
  });
  it("lies as the hour asks at first, and moves strip by strip when the weather turns", () => {
    const crew = awningCrew();
    expect(crew.at(noon, 0)).toMatchObject({ out: true, moving: false });
    const rain = { ...noon, minute: 721, weather: { ...clear, rain: .8 } };
    expect(crew.at(rain, 10)).toMatchObject({ out: false, moving: true });
    let now = 10, last = crew.at(rain, now);
    for (let i = 0; i < 12; i++) last = crew.at(rain, now += STEP_MS);
    expect(last).toMatchObject({ out: false, moving: false }); expect(last.state).toEqual(FURLED);
  });
  it("obeys a visitor until the day agrees, then goes by itself again", () => {
    const crew = awningCrew(), night: AwningMoment = { minute: 1300, weather: clear };
    let now = 0;
    const settle = (moment: AwningMoment) => { let shown = crew.at(moment, now); while (shown.moving) shown = crew.at(moment, now += STEP_MS); return shown; };
    expect(settle(night).out).toBe(false);
    crew.toggle();
    expect(settle(night)).toMatchObject({ out: true, state: SPREAD });
    expect(settle(noon).out).toBe(true);
    expect(settle(night).out).toBe(false);
    settle(noon); crew.toggle();
    expect(settle(noon)).toMatchObject({ out: false, state: FURLED });
  });
});

describe("the body in the scene", () => {
  const map = cityMapFor("rome"), b = map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!, [l, r, n, f] = b.box;
  const pane = Object.assign(new EventTarget(), { dataset: {} as Record<string, string> }) as unknown as HTMLElement;
  const camera = eyeCamera([(l + r) / 2, 60, (n + f) / 2 + 90], 0, .5, 60, 1280, 800, 4000);
  const scene = (more: Partial<ColosseumScene> = {}) => (): ColosseumScene => ({ camera, pane, open: undefined, ghosts: undefined, minute: 720, weather: clear, sun, id: "arena", place: { shell: { first: 30, end: 90 } }, again: () => {}, ...more });
  it("is not there in the other looks and other cities, whose scene stays as it is", async () => {
    const asked = vi.fn(scene());
    for (const look of ["current", "pixel"] as const) { pinLook(look); await loadColosseum(map); expect(colosseumDraw(map, asked)).toBeUndefined(); expect(colosseumPeople(map, 720, camera)).toBeUndefined(); }
    pinLook("detailed");
    expect(colosseumDraw(undefined, asked)).toBeUndefined();
    expect(asked).not.toHaveBeenCalled(); expect(colosseumStands("rome")).toBe(false);
  });
  it("takes the place of the plain body in the Detailed look, and leaves it while its own inside is open", async () => {
    pinLook("detailed");
    await loadColosseum(map);
    let draw = colosseumDraw(map, scene());
    for (let i = 0; i < 6 && !draw; i++) draw = colosseumDraw(map, scene());
    expect(draw?.replacedSpans).toEqual([[30, 90]]); expect(draw?.standIns).toHaveLength(5);
    expect(pane.dataset["awning"]).toBe("out arena");
    // Clothes are made a few a frame, so the house fills over the first frames.
    let people = 0;
    for (let i = 0; i < 4000 && people < 4000; i++) people = colosseumPeople(map, 720, camera)!.items.length;
    expect(people).toBeGreaterThanOrEqual(4000);
    const before = layersSig(draw!.standIns.map(({ version }) => ({ vertices: new Float32Array(), spans: [], alpha: 1, bodies: [], version })));
    pane.dispatchEvent(new Event("noopolis:awning"));
    draw = colosseumDraw(map, scene());
    expect(pane.dataset["awning"]).toBe("in arena");
    draw = colosseumDraw(map, scene({ minute: 760 }));
    expect(layersSig(draw!.standIns.map(({ version }) => ({ vertices: new Float32Array(), spans: [], alpha: 1, bodies: [], version })))).not.toBe(before);
    expect(colosseumDraw(map, scene({ open: { id: "arena", amount: .2 } }))).toBeUndefined();
    expect(colosseumStands("rome")).toBe(false);
    expect(colosseumDraw(map, scene({ ghosts: [[0, 200]] }))).toBeUndefined();
    expect(colosseumDraw(map, scene({ open: { id: "other", amount: 1 } }))).toBeDefined();
  });
  it("leaves the inside out for an eye in the street", async () => {
    pinLook("detailed");
    const street = eyeCamera([(l + r) / 2, 1, (n + f) / 2 + 60], 0, 0, 60, 1280, 800, 4000);
    expect(colosseumDraw(map, scene({ camera: street }))?.standIns).toHaveLength(4);
  });
});
