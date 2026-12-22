// The way of a bather through the Stabian and the Forum Baths. Attested (Mau 1899 ch. XXVII and XXVIII): which room is
// which, benches in the dressing and warm rooms, the hot basin at one end of the caldarium and the wash basin at the
// other, the round cold bath, separate rooms for women with doors of their own on the street. Inferred: the order of the
// rooms on one visit (cold last, after the hot room, a common Roman order), how long people stay and where they sit.
import { roomRect, type BathPlace, type BathTour } from "./pompeii-bath-tour.ts";
import { FORUM_JOB } from "./pompeii-forum-baths.ts";
import type { HallJob } from "./pompeii-bath-halls.ts";
import { ringAreaM2, ringOf } from "./pompeii-bath-hall-kit.ts";
import { STABIAN_JOB } from "./pompeii-stabian-baths.ts";

const FLOOR = 0.03, WATER_FLOOR = 0.12;

/** Places on the bench along one long wall, where the wall behind leaves room for the back: `inM` from wall to bench, seat height, and where along the wall. */
const bench = (job: HallJob, room: string, side: 1 | -1, inM: number, y: number, along: readonly number[], activity = "listening"): BathPlace[] => {
  const v = side * (roomRect(job, room).shortM / 2 - inM - 0.12);
  return along.map((u) => ({ u, v, y, to: [u, 0], step: y - FLOOR, activity }));
};
/** On the rim of the hot basin at the far end of a caldarium, feet in the water. */
const hotRim = (job: HallJob, room: string, across: readonly number[]): BathPlace[] => {
  const end = -roomRect(job, room).longM / 2;
  return across.map((v) => ({ u: end + 1.94, v, y: 0.6, to: [end + 0.5, v], step: 0.48, activity: "talking" }));
};
/** Round the wash basin at the other end. */
const washing = (job: HallJob, room: string, angles: readonly number[]): BathPlace[] => {
  const u = roomRect(job, room).longM / 2 - 1.15;
  return angles.map((a) => ({ u: u - Math.cos(a) * 0.92, v: Math.sin(a) * 0.92, y: FLOOR, to: [u, 0], activity: "checking" }));
};
/** On the rim of the round cold bath, feet in the water. */
const coldRim = (job: HallJob, room: string, count: number, from: number): BathPlace[] => {
  const r = Math.sqrt(ringAreaM2(ringOf(job.spaces, room)) / Math.PI) * 0.6;
  return Array.from({ length: count }, (_, i) => from + (i / count) * Math.PI * 2).map((a) => ({ u: Math.cos(a) * r, v: Math.sin(a) * r, y: 0.5, to: [0, 0], step: 0.5 - WATER_FLOOR, activity: "listening" }));
};
const roundLane = (job: HallJob, room: string): number => Math.sqrt(ringAreaM2(ringOf(job.spaces, room)) / Math.PI) * 0.69;

export const STABIAN_MEN: BathTour = {
  id: "stabian-baths.men", job: STABIAN_JOB, everyMin: 1.6, walkMin: 1.2,
  rooms: { 1: { lane: [0, -2.9, 2.4] }, 3: { lane: [0, -5.2, 1.7] }, 5: { lane: [0, -6.2, 6.4] }, 4: { ringM: roundLane(STABIAN_JOB, "4") } },
  steps: [
    { by: [[-32.1, 55.05], [-32.7, 54.1], [-33.47, 53.22], [-33.85, 52.4], [-32.4, 51.35], [-31.85, 50.5]] }, "1",
    { room: "2", minutes: 6, places: [...bench(STABIAN_JOB, "2", -1, 0.45, 0.5, [-4.6, -3.2, -1.8, -0.4, 1, 2.4, 3.8], "checking")] },
    { room: "3", minutes: 6.6, places: [...bench(STABIAN_JOB, "3", 1, 0.56, 0.44, [0.8, 1.6, 2.4]), ...bench(STABIAN_JOB, "3", -1, 0.56, 0.44, [0.6, 1.4])] },
    { room: "5", minutes: 10, places: [...hotRim(STABIAN_JOB, "5", [-2.4, -1.2, 0, 1.2, 2.4]), ...washing(STABIAN_JOB, "5", [-1.5, 0, 1.5])] },
    "3", "2", "1",
    { room: "4", minutes: 3, places: coldRim(STABIAN_JOB, "4", 5, 0.4) },
    "1",
    { room: "2", minutes: 5, places: [...bench(STABIAN_JOB, "2", 1, 0.45, 0.5, [-1.6, -0.6, 0.3, 2.7, 3.7], "checking")] },
    "1", { by: [[-31.85, 50.5], [-32.4, 51.35], [-33.85, 52.4], [-33.47, 53.22], [-32.7, 54.1], [-32.1, 55.05]] },
  ],
};

export const STABIAN_WOMEN: BathTour = {
  id: "stabian-baths.women", job: STABIAN_JOB, everyMin: 2, walkMin: 1.2,
  rooms: { 9: { lane: [0, -3.2, 3.6] } },
  steps: [
    { tight: true, by: [[-36.3, 31.1], [-36.6, 31.7], [-38.5, 32.95], [-39.4, 33.6], [-39.55, 34.0]] },
    { room: "11", minutes: 6, places: bench(STABIAN_JOB, "11", -1, 0.45, 0.5, [-4.6, -3.7, -1.6, -0.4, 0.8, 2, 3.2], "checking") },
    { room: "10", minutes: 8, places: [...bench(STABIAN_JOB, "10", 1, 0.56, 0.44, [-3.3, -2.4, -1.5]), ...bench(STABIAN_JOB, "10", -1, 0.56, 0.44, [3.3, 2.5, -2.1])] },
    { room: "9", minutes: 10, places: [...hotRim(STABIAN_JOB, "9", [-1.8, -0.6, 0.6, 1.8]), ...washing(STABIAN_JOB, "9", [-1.4, 0, 1.4])] },
    "10",
    { room: "11", minutes: 5, places: bench(STABIAN_JOB, "11", 1, 0.45, 0.5, [-0.9, 0.4, 3.9, 5.2, 6.2], "checking") },
    { tight: true, by: [[-39.55, 34.0], [-39.4, 33.6], [-38.5, 32.95], [-36.6, 31.7], [-36.3, 31.1]] },
  ],
};

export const FORUM_MEN: BathTour = {
  id: "forum-baths.men", job: FORUM_JOB, everyMin: 1.8, walkMin: 1.2,
  rooms: { duppercase: { lane: [0, -2.4, 4] }, euppercase: { lane: [0, -5, 5.4] }, cuppercase: { ringM: roundLane(FORUM_JOB, "cuppercase") } },
  steps: [
    { by: [[-158.3, 18.3], [-157.5, 20.6], [-157.1, 21.52]] },
    { room: "buppercase", minutes: 6, places: bench(FORUM_JOB, "buppercase", 1, 0.45, 0.5, [-4.6, -3.5, -2.4, -1.3, -0.2], "checking") },
    { room: "duppercase", minutes: 8, places: [...bench(FORUM_JOB, "duppercase", 1, 0.5, 0.44, [-2.2, -1, 0.2, 1.3]), ...bench(FORUM_JOB, "duppercase", -1, 0.5, 0.44, [3, -1.6])] },
    { room: "euppercase", minutes: 10, places: [...hotRim(FORUM_JOB, "euppercase", [-1.9, -0.7, 0.5, 1.7]), ...washing(FORUM_JOB, "euppercase", [-1.4, 0, 1.4])] },
    "duppercase", "buppercase",
    { room: "cuppercase", minutes: 3, places: coldRim(FORUM_JOB, "cuppercase", 4, 0.9) },
    { room: "buppercase", minutes: 5, places: bench(FORUM_JOB, "buppercase", 1, 0.45, 0.5, [0.9, 2, 3.1, 4.2], "checking") },
    { by: [[-157.1, 21.52], [-157.5, 20.6], [-158.3, 18.3]] },
  ],
};

export const FORUM_WOMEN: BathTour = {
  id: "forum-baths.women", job: FORUM_JOB, everyMin: 3, walkMin: 1.2,
  rooms: { h: { lane: [0, -2.4, -1] }, f: { lane: [0, -2.4, 2.4] }, g: { lane: [0, -2.4, 2.4] } },
  steps: [
    { tight: true, by: [[-171.6, 25.95], [-171.2, 25.75], [-169.95, 25.2], [-169.55, 25.9], [-169.4, 26.43], [-168.94, 26.73], [-168.62, 27.35], [-168.72, 27.95]] },
    { room: "h", minutes: 5, places: bench(FORUM_JOB, "h", 1, 0.45, 0.5, [-1.95, -1.2, -0.45], "checking") },
    { room: "g", minutes: 8, places: bench(FORUM_JOB, "g", -1, 0.5, 0.44, [-2.2, -1, 0.2, 1.4]) },
    { tight: true, by: [[-166.65, 28.12], [-166.9, 27.7], [-167.05, 27.2]] },
    { room: "f", minutes: 9, places: [...hotRim(FORUM_JOB, "f", [-0.5, 0.3, 1.1]), ...washing(FORUM_JOB, "f", [-0.9, 0.3])] },
    { tight: true, by: [[-167.05, 27.2], [-166.9, 27.7], [-166.65, 28.12]] }, "g",
    { room: "h", minutes: 4, places: [-1.9, -1, -0.1].map((u) => ({ u, v: -1, y: FLOOR, to: [u, -2] as const, activity: "checking" })) },
    { tight: true, by: [[-168.72, 27.95], [-168.62, 27.35], [-168.94, 26.73], [-169.4, 26.43], [-169.55, 25.9], [-169.95, 25.2], [-171.2, 25.75], [-171.6, 25.95]] },
  ],
};
