// Close and middle shots of the vehicles on a stretch of road, and strips of their motion: a car braking to a stop and
// rocking back, pulling away, a cyclist pedalling and leaning into a bend, indicators and brake lights at night. Drawn
// by the real scene painter (vehicle-stage-test-support.ts), so the dev server must be running:
//   node --conditions=noopolis-source scripts/vehicle-stage.ts --origin=http://localhost:56710/ --out=<dir> [--only=car]
import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Page } from "playwright-core";
import { routeMotion } from "../src/worlds/engines/street/layout/street-vehicle-motion.ts";
import type { VehicleMotion } from "../src/worlds/shared/layout/vehicle-rig.ts";
import { launchChrome } from "./chrome-driver.ts";

const run = promisify(execFile);
const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const stage = "/src/worlds/shared/view/vehicle-stage-test-support.ts";

type Point = readonly [number, number, number];
interface StageVehicle { mode: string; vehicleModel?: string; at: Point; heading?: number; parked?: boolean; motion?: readonly VehicleMotion[];
  carForm?: string; tallTaxi?: boolean }
interface Shot { name: string; vehicles: readonly StageVehicle[]; frames?: number; minute?: number; eye: Point; yaw: number; tilt: number;
  fov?: number; width?: number; height?: number }

const metre = 1 / 1.75, step = .25;
// The motion at each frame of a vehicle whose distance in metres at second t is `metresAt`, bending at `turn` rad/m.
function motions(frames: number, metresAt: (t: number) => number, turn = 0, every = step): VehicleMotion[] {
  return Array.from({ length: frames }, (_, i) => routeMotion((tick) => metresAt(tick) * metre, (travel) => travel / metre * turn,
    { tick: i * every, tickSeconds: 1, metre }));
}
// Braking from 9 m/s at 2.6 m/s² to a stop, then standing.
const braking = (t: number): number => { const stop = 9 / 2.6, s = Math.min(t, stop); return 9 * s - 1.3 * s * s; };
// Pulling away from rest, as a released queue does.
const launching = (t: number): number => t <= 0 ? 0 : 1.3 * 9 * (t - 2.4 * (1 - Math.exp(-t / 2.4)));
const steady = (speed: number) => (t: number): number => speed * t;

const side: Pick<Shot, "eye" | "yaw" | "tilt"> = { eye: [0, .7, 3.4], yaw: 0, tilt: .02 };
const quarter: Pick<Shot, "eye" | "yaw" | "tilt"> = { eye: [3.4, 1.4, 3.6], yaw: .76, tilt: .12 };
const rear: Pick<Shot, "eye" | "yaw" | "tilt"> = { eye: [-4.6, 1.3, 1.4], yaw: -1.27, tilt: .12 };
const shots: readonly Shot[] = [
  { name: "cars-close", ...quarter, vehicles: [{ mode: "drive", at: [0, 0, 0], motion: motions(1, steady(8)) },
    { mode: "van", at: [-3.4, 0, -1.6], motion: motions(1, steady(8)) }, { mode: "taxi", at: [3.2, 0, -1.8], motion: motions(1, steady(8)) }] },
  { name: "cars-mid", eye: [12, 5, 14], yaw: .71, tilt: .27, vehicles: [{ mode: "drive", at: [0, 0, 0], motion: motions(1, steady(8)) },
    { mode: "van", at: [-3.4, 0, -1.6] }, { mode: "taxi", at: [3.2, 0, -1.8] }, { mode: "bus", at: [-1, 0, 1.6] }] },
  { name: "car-forms", eye: [3.2, 2.2, 7.2], yaw: .38, tilt: .2, fov: 46, width: 800, vehicles: [
    { mode: "drive", carForm: "sedan", at: [-3.6, 0, -.9] }, { mode: "drive", carForm: "hatchback", at: [-.6, 0, -.9] },
    { mode: "drive", carForm: "compact-hatchback", at: [2.2, 0, -.9] }, { mode: "drive", carForm: "kei", at: [4.9, 0, -.9] },
    { mode: "taxi", at: [-1.8, 0, 1.2] }, { mode: "taxi", tallTaxi: true, at: [1.4, 0, 1.2] }] },
  { name: "car-braking", ...side, frames: 22, vehicles: [{ mode: "drive", at: [0, 0, 0], motion: motions(22, braking) }] },
  { name: "car-launch", ...side, frames: 16, vehicles: [{ mode: "drive", at: [0, 0, 0], motion: motions(16, launching) }] },
  { name: "night-turn", ...rear, minute: 22 * 60, frames: 6, vehicles: [{ mode: "drive", at: [0, 0, 0],
    motion: motions(6, braking, .03, .33).map((m) => ({ ...m, braking: true })) }, { mode: "van", at: [-4, 0, -1.6], motion: motions(6, steady(3), -.04, .33) }] },
  { name: "transit-mid", eye: [0, 4, 15], yaw: 0, tilt: .2, fov: 50, vehicles: [{ mode: "bus", at: [-6, 0, 0] }, { mode: "tram", at: [0, 0, -2.4] },
    { mode: "bus", vehicleModel: "double-decker-bus", at: [6, 0, 0] }, { mode: "tram", vehicleModel: "yellow-tram", at: [5, 0, -4.2] },
    { mode: "train", vehicleModel: "sbahn-br481", at: [-6, 0, -5] }] },
  { name: "bus-close", ...quarter, vehicles: [{ mode: "bus", at: [0, 0, 0], motion: motions(1, braking) }] },
  { name: "cyclist", eye: [0, .7, 2.4], yaw: 0, tilt: .02, frames: 12, vehicles: [{ mode: "cycle", at: [0, 0, 0], motion: motions(12, steady(4.2), 0, .1) }] },
  { name: "cyclist-bend", eye: [-3.2, .9, .2], yaw: -1.51, tilt: .05, frames: 6, vehicles: [{ mode: "cycle", at: [0, 0, 0], motion: motions(6, steady(4.6), .12, .2) }] },
];

async function render(page: Page, shot: Shot): Promise<string[]> {
  const full = { frames: 1, minute: 13 * 60, fov: 40, width: 640, height: 400, ...shot };
  return page.evaluate(`import("${stage}").then((m) => m.renderVehicleStage(${JSON.stringify(full)}))`) as Promise<string[]>;
}

async function main(): Promise<void> {
  const origin = arg("origin", "http://localhost:56710/"), out = path.resolve(arg("out", "vehicle-stage")), only = arg("only", "");
  const frames = path.join(out, "frames");
  await mkdir(frames, { recursive: true });
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    await page.goto(origin + "about/");
    for (const shot of shots.filter((s) => s.name.startsWith(only))) {
      const pictures = await render(page, shot);
      const names = await Promise.all(pictures.map(async (data, i) => {
        const file = path.join(pictures.length > 1 ? frames : out, pictures.length > 1 ? `${shot.name}-${String(i).padStart(2, "0")}.png` : `${shot.name}.png`);
        await writeFile(file, Buffer.from(data.replace(/^data:image\/png;base64,/, ""), "base64"));
        return file;
      }));
      if (names.length > 1) {
        const file = path.join(out, `${shot.name}-strip.png`), across = Math.min(names.length, 6);
        await run("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(frames, `${shot.name}-%02d.png`), "-vf",
          `scale=320:-1,tile=${across}x${Math.ceil(names.length / across)}`, file]);
      }
      console.log(shot.name, names.length);
    }
  } finally {
    await browser.close();
  }
  if (arg("keep-frames", "0") !== "1") await rm(frames, { recursive: true });
}

await main();
