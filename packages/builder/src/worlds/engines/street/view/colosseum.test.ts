// The new body of the Colosseum: only the Detailed look of Rome has it, its awning goes by the day and by a visitor's order.
import { afterEach, describe, expect, it, vi } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import { eyeCamera } from "../../../shared/layout/index.ts";
import { FURLED, SPREAD } from "../layout/colosseum-awning.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { awningCrew, awningDue, STEP_MS, type AwningMoment } from "./colosseum-awning-crew.ts";
import { colosseumDraw, colosseumOpened, colosseumPeople as peopleOn, colosseumStands, loadColosseum, type ColosseumScene } from "./colosseum.ts";

const clear = { sun: 1, rain: 0, wind: .2 }, sun = [0, .6, .8] as const, noon: AwningMoment = { minute: 720, weather: clear, sun };
const canvas = standInCanvas(), colosseumPeople = (map: Parameters<typeof peopleOn>[0], minute: number, camera: Parameters<typeof peopleOn>[2]) => peopleOn(map, minute, camera, canvas);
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
  const camera = eyeCamera([(l + r) / 2, 32, (n + f) / 2 + 30], 0, .82, 60, 1280, 800, 4000), far = eyeCamera([(l + r) / 2, 80, (n + f) / 2 + 120], 0, .58, 60, 1280, 800, 4000);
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
    for (let i = 0; i < 9 && !draw; i++) draw = colosseumDraw(map, scene());
    expect(draw?.replacedSpans).toEqual([[30, 90]]); expect(draw?.standIns).toHaveLength(6);
    expect(pane.dataset["awning"]).toBe("out arena");
    const before = draw!.standIns!.map(({ version }) => version);
    pane.dispatchEvent(new Event("noopolis:awning"));
    draw = colosseumDraw(map, scene());
    expect(pane.dataset["awning"]).toBe("in arena");
    draw = colosseumDraw(map, scene({ minute: 760 }));
    expect(draw!.standIns!.map(({ version }) => version)).not.toEqual(before);
    // Clothes are made a few a frame, so the house fills over the first frames.
    let people = 0;
    for (let i = 0; i < 4000 && people < 4000; i++) people = colosseumPeople(map, 720, camera)!.items.length;
    expect(people).toBeGreaterThanOrEqual(4000);
    // Those of a few pixels cost few triangles; from the arena they have hands and feet again.
    const faces = (at: typeof camera): number[] => colosseumPeople(map, 720, at)!.items.map(({ mesh }) => mesh.faces.reduce((n, { points }) => n + points.length - 2, 0));
    expect(Math.min(...faces(camera))).toBeLessThan(50); expect(Math.min(...faces(eyeCamera([(l + r) / 2, 23, (n + f) / 2], 0, 0, 60, 1280, 800, 4000)))).toBeGreaterThan(100);
    // Under the cloth nobody is drawn for an eye above it; the cut away seats have no cloth.
    pane.dispatchEvent(new Event("noopolis:awning")); colosseumDraw(map, scene({ minute: 800 }));
    const covered = colosseumPeople(map, 720, camera)!.items.length;
    expect(covered).toBeGreaterThan(0); expect(covered).toBeLessThan(people * .6);
    colosseumDraw(map, scene({ minute: 800, open: { id: "arena", amount: 1, inside: { index: 1 } } })); expect(colosseumPeople(map, 720, camera)!.items.length).toBeGreaterThanOrEqual(4000);
    expect(colosseumDraw(map, scene({ open: { id: "arena", amount: .2 } }))).toBeUndefined();
    expect(pane.dataset["ships"], "who opens the building can still start the show").toBe("ready arena");
    expect(colosseumStands("rome")).toBe(true); expect(colosseumPeople(map, 720, camera)).toBeUndefined();
    expect(colosseumDraw(map, scene({ ghosts: [[0, 200]] }))).toBeUndefined();
    expect(colosseumDraw(map, scene({ open: { id: "other", amount: 1 } }))).toBeDefined();
  });
  it("shows a full house as one model from afar, and each person alone near by or while they come", async () => {
    pinLook("detailed");
    await loadColosseum(map);
    let shown = colosseumDraw(map, scene({ camera: far }));
    const apart = shown!.standIns!.length;
    for (let i = 0; i < 4000 && shown!.standIns!.length === apart; i++) shown = colosseumDraw(map, scene({ camera: far }));
    expect(shown!.standIns).toHaveLength(apart + 1); expect(colosseumPeople(map, 720, far)).toEqual({ poses: [], items: [] });
    colosseumDraw(map, scene()); expect(colosseumPeople(map, 720, camera)!.items.length).toBeGreaterThan(0);
    expect(colosseumDraw(map, scene({ camera: far, minute: 480 }))!.standIns).toHaveLength(apart); expect(colosseumPeople(map, 480, far)!.items.length).toBeGreaterThan(0);
  });
  it("leaves the inside out for an eye in the street", async () => {
    pinLook("detailed");
    const street = eyeCamera([(l + r) / 2, 1, (n + f) / 2 + 60], 0, 0, 60, 1280, 800, 4000);
    expect(colosseumDraw(map, scene({ camera: street }))?.standIns).toHaveLength(4);
  });
  it("opens on its stairs and underground, and leaves every other floor as it is", async () => {
    const mesh = { vertices: new Float32Array(), robotBodies: [] } as never, at = [0, 0, 0] as const;
    const floor = (id: string, index: number) => ({ id, amount: 1, layers: [{ mesh, alpha: 1 }], walls: [{}] as readonly object[], stairs: { index, at }, inside: { index, labels: [{ name: "Spoliarium", at }, { name: "Arena Floor", at }] } });
    const arena = floor("arena", 0), other = floor("other", 0), open = (f: typeof arena) => colosseumOpened(map, f, camera, () => {});
    pinLook("detailed"); await loadColosseum(map);
    for (let i = 0; i < 10; i++) colosseumDraw(map, scene());
    expect(open(other)).toBe(other); expect(colosseumOpened(undefined, arena, camera, () => {})).toBe(arena);
    for (const look of ["current", "pixel"] as const) { pinLook(look); expect(open(arena)).toBe(arena); }
    pinLook("detailed");
    const ground = open(arena) as typeof arena & { groundCut?: unknown };
    expect(ground.layers).toHaveLength(1); expect(ground.layers[0]!.mesh).not.toBe(mesh); expect(ground.stairs.index).toBe(0); expect(ground.stairs.at).not.toEqual(at); expect(ground.walls).toEqual([]); expect(ground.groundCut).toBeDefined();
    const names = ground.inside.labels.map(({ name }) => name);
    expect(names).toContain("Spoliarium"); expect(names).toContain("Covered passage of Commodus"); expect(names).not.toContain("Arena Floor");
    const seats = open(floor("arena", 1)) as typeof ground;
    expect(seats.groundCut).toBeUndefined(); expect(seats.layers.length).toBeGreaterThan(1);
    colosseumDraw(map, scene({ open: { id: "arena", amount: 1, inside: { index: 0 } } })); expect(colosseumStands("rome")).toBe(true); expect(colosseumPeople(map, 720, camera)).toBeUndefined();
    colosseumDraw(map, scene({ open: { id: "arena", amount: 1, inside: { index: 1 } } })); expect(colosseumPeople(map, 720, camera)).toBeDefined();
  });
});
