import { describe, expect, it } from "vitest";
import { eyeCamera, sceneCamera, type WorldFloor } from "../../../shared/layout/index.ts";
import { PEOPLE_SCALE, WALK_Y } from "./city-map-levels.ts";
import { clearSpot, firstPersonPose, matchSky, walkGlide, walkOrigin, walkSpace, walkStep } from "./first-person.ts";
import { vehicleObstacles } from "./street-shot-world.ts";
import type { StreetBuilding, StreetScene } from "./street-scene.ts";
import type { CityMap } from "./city-map-data.ts";

const house = { x: 0, z: -3, kind: "home", shell: { width: 4, depth: 4, height: 3, base: 0 },
  plan: { floors: [[], []] } } as unknown as StreetBuilding;
const city = { bodyScale: PEOPLE_SCALE, bounds: [-10, 10, -10, 10], buildings: new Map([["house", house]]) } as unknown as StreetScene;
const forward = { forward: 1, right: 0, run: false };
const space = walkSpace(city, undefined, undefined, []);

describe("first person", () => {
  it("uses the current pan and the drawn metre for eye height, stride and running", () => {
    const view = sceneCamera(city.bounds, 2, { yaw: 0, tilt: .8, zoom: 2, orbitPan: { x: 40, y: 30 } }, 800, 600);
    const at = walkOrigin(view), centre = view.project(at);
    expect(centre.x).toBeCloseTo(400);
    expect(centre.y).toBeCloseTo(300);
    expect(firstPersonPose(at, 1.65 * space.metre, 0, 0).eye[1]).toBeCloseTo(WALK_Y + 1.65 / 2.4);
    const step = walkStep(space, [0, WALK_Y, 3], 0, { ...forward, right: 1 }, 1);
    expect(Math.hypot(step[0], step[2] - 3)).toBeCloseTo(1.4 / 2.4);
    const run = walkStep(space, [0, WALK_Y, 3], Math.PI / 2, { ...forward, run: true }, 1);
    expect(run[0]).toBeCloseTo(-3.5 / 2.4);
    const camera = eyeCamera(run, Math.PI / 2, 0, 64, 800, 600);
    expect(camera.project([run[0] - 1, run[1], run[2]]).x).toBeCloseTo(400);
  });

  it("matches the parallel map to within a pixel at both ends of a glide", () => {
    const sky = { eye: [0, 0, 100], look: [0, 0, 0], fov: 14 } as const;
    const { eye, fov } = matchSky(sky, 14);
    const lens = eyeCamera(eye, 0, 0, fov, 800, 600, eye[2] * 2);
    const scale = 300 / (100 * Math.tan(14 * Math.PI / 360));
    for (const z of [-10, 0, 10]) expect(Math.abs(lens.project([14, 0, z]).x - (400 + 14 * scale))).toBeLessThan(1);
    const ground = firstPersonPose([0, 0, 0], 1, 0, .04);
    expect(matchSky(ground, 14)).toBe(ground);
  });

  it("descends vertically as it enters a narrow street, with the same endpoints as the other shots", () => {
    const sky = { eye: [20, 91, 150], look: [0, 0, 0], fov: 14 } as const;
    const goal = firstPersonPose([0, 0, 0], 1, 0, .04);
    expect(walkGlide(sky, goal, 0).eye[2]).toBeCloseTo(150);
    expect(walkGlide(sky, goal, .85).eye[2]).toBeLessThan(.05);
    expect(walkGlide(sky, goal, 1)).toEqual(goal);
  });

  it("lands off a roof and cannot run through a wall or a low parked car", () => {
    const outside = clearSpot(space, [0, 0, -3])!;
    expect(space.clear(outside[0], outside[2])).toBe(true);
    expect(walkStep(space, [0, 0, 0], 0, { ...forward, run: true }, 6)[2]).toBeGreaterThan(-1);
    const car = vehicleObstacles([{ mode: "car", at: [0, WALK_Y, 2], scale: PEOPLE_SCALE }], [0, 0, 0], undefined, {});
    expect(car[0]!.top).toBeLessThan(WALK_Y + 1.65 * space.metre);
    const street = walkSpace(city, undefined, undefined, car);
    expect(street.clear(0, 2)).toBe(false);
    expect(walkStep(street, [0, WALK_Y, 4], 0, { ...forward, run: true }, 3)[2]).toBeGreaterThan(2);
  });

  it("allows a bridge over the water and stops at a mapped fence", () => {
    const map = { water: [[[[-6, -2], [6, -2], [6, 2], [-6, 2]]]], outline: [], ways: [],
      cover: [{ kind: "bridge", rings: [[[1, -3], [4, -3], [4, 3], [1, 3]]], box: [1, 4, -3, 3] }],
      barriers: [{ kind: "fence", points: [[-5, 5], [5, 5]] }], groundOffset: () => 0, buildingsNear: () => [] } as unknown as CityMap;
    const bank = walkSpace(city, map, undefined, []);
    expect(bank.clear(0, 0)).toBe(false);
    expect(bank.clear(2, 0)).toBe(true);
    expect(walkStep(bank, [0, WALK_Y, 4], 0, forward, 12)[2]).toBeGreaterThan(2);
    expect(walkStep(bank, [0, WALK_Y, 6], 0, forward, 12)[2]).toBeGreaterThan(5);
  });

  it("walks only within the open storey and cannot step across a partition", () => {
    const inside = { base: 1.5, partitions: [[[-2, 1.5, -3], [2, 1.5, -3]]] } as unknown as WorldFloor;
    const storey = { building: house, floor: 1, inside };
    const view = sceneCamera(city.bounds, 2, { yaw: 0, tilt: .8, zoom: 2, orbitPan: { x: 4000, y: 0 } }, 800, 600);
    expect(walkOrigin(view, undefined, storey)).toEqual([house.x, inside.base, house.z]);
    const room = walkSpace(city, undefined, storey, []);
    expect(room.clear(0, -2)).toBe(true);
    expect(room.clear(0, 0)).toBe(false);
    const step = walkStep(room, [0, 1.5, -2], 0, forward, 8);
    expect(step[2]).toBeGreaterThan(-3);
    expect(step[1]).toBe(1.5);
  });
});
