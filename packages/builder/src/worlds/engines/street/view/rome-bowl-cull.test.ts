// The house of the Colosseum sits behind a closed wall: a view from the street sees none of it and draws none of it, while
// an eye inside, an eye over the rim and a building shown open keep every spectator in view.
import { describe, expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { projectFromTemplate, registryTemplate } from "../../../../simulation/catalog/index.ts";
import { eyeCamera, sceneCamera, type SceneCamera } from "../../../shared/layout/index.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { createStreetWalkers, type PreparedWalkers, type WalkerFrameInput } from "./street-walkers.ts";

const project = validateSociety(projectFromTemplate(registryTemplate("society/rome")));
const city = cityMapScene(project, false, false), walkers = createStreetWalkers(city, project), seats = city.bleachers ?? [];
const shell = seats[0]!.shell!, [cx, cz, radius, top, ux, uz, stretch] = shell;
/** A world point `u` long radii along the oval and `v` short ones across it. */
const at = (u: number, v: number, y: number): [number, number, number] =>
  [cx + ux * u * radius - uz * v * radius / stretch, y, cz + uz * u * radius + ux * v * radius / stretch];
const spectators = (eye: [number, number, number], overlay?: { id: string; amount: number }): number => {
  const yaw = Math.atan2(eye[0] - cx, eye[2] - cz), away = Math.hypot(eye[0] - cx, eye[2] - cz), tilt = Math.atan2(eye[1] - top * .6, away);
  return drawn(eyeCamera(eye, yaw, tilt, 60, 1280, 800, 4000), overlay);
};
const drawn = (camera: SceneCamera, overlay?: { id: string; amount: number }): number => {
  const frame = walkers.prepare({ camera, walkers: [], crowd: { at: {}, travelling: 0 },
    recordedCohortMoving: 0, renderTick: 1, overlay, selectedId: null } as unknown as WalkerFrameInput) as PreparedWalkers;
  return frame.drawnWalkers;
};
const street = Math.min(...seats.map((seat) => seat.y));

describe("the house of the Colosseum", () => {
  it("lies whole inside its wall", () => {
    expect(seats.length).toBeGreaterThan(5000);
    for (const seat of seats) {
      const x = seat.x - cx, z = seat.z - cz, u = (x * ux + z * uz) / radius, v = (z * ux - x * uz) * stretch / radius;
      expect(u * u + v * v).toBeLessThan(.95);
      expect(seat.y).toBeLessThan(top - 1);
    }
  });
  it("is not drawn for an eye in the street, on any side", () => {
    for (const [u, v] of [[1.3, 0], [-1.6, .2], [.3, 1.5], [0, -1.4], [2.5, 2.5]] as const) expect(spectators(at(u, v, street))).toBe(0);
  });
  it("shows only its far upper rows over the wall in a level view without an eye, and all of it from high above", () => {
    const wall = [cx + ux * radius, top * .4, cz + uz * radius];
    const view = (tilt: number, yaw: number, pivot: readonly number[], zoom: number): SceneCamera =>
      sceneCamera(city.bounds, city.height, { yaw, tilt, zoom, orbitPan: { x: 0, y: 0 } }, 1280, 800, false, [...pivot]);
    const whole = drawn(view(1.4, 0, [cx, 0, cz], 6));
    expect(whole).toBeGreaterThan(5000);
    for (let yaw = 0; yaw < 6; yaw++) expect(drawn(view(.14, yaw, [cx, 0, cz], 6))).toBeLessThan(whole / 8);
    expect(drawn(view(.14, Math.atan2(ux, uz), wall, 56))).toBeLessThan(whole / 20);
  });
  it("is drawn for an eye on the sand, an eye over the rim, and while a building stands open", () => {
    expect(spectators(at(.2, 0, street))).toBeGreaterThan(500);
    expect(spectators(at(1.5, 0, top * 3))).toBeGreaterThan(500);
    expect(spectators(at(1.3, 0, street), { id: "open", amount: 1 })).toBeGreaterThan(500);
  });
});
