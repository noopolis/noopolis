// A small scene kit for the AD 320 Caelian, Lateran and Porta Capena cutaway interiors: it wraps the Aventine plan
// frame (exterior axes in metres) with the paints and the furnishings every Caelian plan shares (altars, braziers,
// benches, bunks, shelves, stacks, amphorae, counters, statues), so each plan is a short list of placements.
// Pure CitySolids: no city names, no three.js.
import { ancientPaint, citySolids, illuminated, type CitySolids, type FloorFixtures, type Material, type PlaceFrame } from "../../../shared/layout/index.ts";
import { enthronedStatue, standingStatue, type StandingStatueOptions } from "./ancient-statue-kit.ts";
import { lathe } from "./city-landmark-kit.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { planKit, PLAN_FLOOR, type PlanKit } from "./rome-aventine-plan-frame.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

export interface Paints {
  marble: Material; trav: Material; brick: Material; tufa: Material; plaster: Material; stucco: Material; floor: Material;
  coccio: Material; giallo: Material; porphyry: Material; granite: Material; bronze: Material; gilt: Material; wood: Material;
  terra: Material; flame: Material; straw: string; iron: Material; water: string; lime: string; cloth: string;
}

export interface Label { name: string; at: [number, number, number] }

export interface Scene extends PlanKit {
  p: Paints;
  labels: Label[];
  /** Pushes a label at plan metres (u, v) and `h` metres above the floor. */
  label(name: string, u: number, v: number, h?: number): void;
  /** `baseM` stands an altar, a brazier or a bench on a step or a platform instead of the floor. */
  altar(u: number, v: number, w?: number, d?: number, h?: number, baseM?: number): void;
  brazier(u: number, v: number, s?: number, baseM?: number): void;
  bench(u: number, v: number, long: number, wide?: number, h?: number, turn?: number, baseM?: number): void;
  bunk(u: number, v: number, turn?: number): void;
  rack(u: number, v: number, long: number, turn?: number): void;
  jar(u: number, v: number, r?: number, h?: number): void;
  stack(u: number, v: number, w: number, d: number, h: number, color: Material, courses?: number, turn?: number): void;
  counter(u: number, v: number, long: number, turn?: number): void;
  statue(u: number, v: number, o: Omit<StandingStatueOptions, "at" | "y" | "yaw"> & { yawDeg?: number; baseM?: number }): void;
  throne(u: number, v: number, heightM: number, yawDeg: number, o?: { body?: Material; headgear?: "diadem" | "radiate" | "modius" | "none"; pedestalH?: number; baseM?: number }): void;
  faces(): FloorFixtures[];
}

const paints = (): Paints => {
  const L = ROME_MARBLE_LOOK, B = ROME_BRICK_LOOK, S = ROME_STONES;
  return {
    marble: ancientPaint("whiteMarble", L.marble), trav: ancientPaint("limestone", L.stone), brick: ancientPaint("latericium", B.brick),
    tufa: ancientPaint("greyTuff", "#968a78"), plaster: ancientPaint("plaster", S.stucco), stucco: ancientPaint("plaster", S.stuccoShade),
    floor: ancientPaint("tesserae", "#dcd4c4"), coccio: ancientPaint("cocciopesto", "#bc7f66"), giallo: ancientPaint("colouredMarble", S.gialloAntico),
    porphyry: ancientPaint("colouredMarble", S.porphyry), granite: ancientPaint("limestone", S.greyGranite), bronze: ancientPaint("bronze", S.bronze),
    gilt: ancientPaint("bronze", S.giltBronze), wood: ancientPaint("timber", "#8a5a36"), terra: ancientPaint("terracotta", B.roof),
    flame: illuminated("#ffba5a"), straw: "#cdb877", iron: ancientPaint("bronze", "#4a4a48"), water: B.water, lime: "#e8e2d2", cloth: "#9a3b32",
  };
};

/** Opens a scene over a plan frame. `south` reads the frame the Aventine baths and port use; a temple reads its own. */
export function openScene(frame: PlaceFrame, south: boolean | "east" = false): Scene {
  const m: CitySolids = citySolids(), k = planKit(frame, m, south), p = paints(), labels: Label[] = [];
  const at3 = (u: number, v: number, h: number): [number, number, number] => { const [x, z] = k.at(u, v); return [x, PLAN_FLOOR + h / M, z]; };
  const scene: Scene = {
    ...k, p, labels,
    label: (name, u, v, h = 1.6) => { labels.push({ name, at: at3(u, v, h) }); },
    altar: (u, v, w = 1.2, d = 0.9, h = 1.05, baseM = 0) => {
      k.box(u, v, baseM, w * 1.2, d * 1.2, 0.18, p.trav);
      k.box(u, v, baseM + 0.18, w, d, h - 0.3, p.marble);
      k.box(u, v, baseM + h - 0.12, w * 1.14, d * 1.14, 0.14, p.trav);
    },
    brazier: (u, v, s = 1, baseM = 0) => {
      k.box(u, v, baseM, 0.36 * s, 0.36 * s, 0.58 * s, p.bronze);
      k.box(u, v, baseM + 0.58 * s, 0.26 * s, 0.26 * s, 0.15 * s, p.flame);
    },
    bench: (u, v, long, wide = 0.5, h = 0.45, turn = 0, baseM = 0) => {
      k.box(u, v, baseM + h - 0.08, long, wide, 0.08, p.wood, turn);
      for (const s of [-1, 1]) {
        const du = Math.cos(turn) * (long / 2 - 0.12) * s, dv = Math.sin(turn) * (long / 2 - 0.12) * s;
        k.box(u + du, v + dv, baseM, 0.08, wide * 0.9, h - 0.08, p.wood, turn);
      }
    },
    bunk: (u, v, turn = 0) => {
      for (const [tier, h] of [[0, 0.32], [1, 1.12]] as const) {
        k.box(u, v, h, 2.0, 0.85, 0.08, p.wood, turn);
        k.box(u, v, h + 0.08, 1.9, 0.75, 0.1, p.straw, turn);
        if (tier === 1) k.box(u + Math.cos(turn) * 0.85, v + Math.sin(turn) * 0.85, h + 0.18, 0.3, 0.55, 0.1, p.cloth, turn);
      }
      for (const [du, dv] of [[-0.95, -0.4], [0.95, -0.4], [-0.95, 0.4], [0.95, 0.4]] as const) {
        k.box(u + Math.cos(turn) * du - Math.sin(turn) * dv, v + Math.sin(turn) * du + Math.cos(turn) * dv, 0, 0.07, 0.07, 1.8, p.wood);
      }
    },
    rack: (u, v, long, turn = 0) => {
      k.box(u, v, 0.7, long, 0.1, 0.08, p.wood, turn);
      k.box(u, v, 1.5, long, 0.1, 0.08, p.wood, turn);
      for (let i = 0; i < Math.max(3, Math.round(long / 0.5)); i++) {
        const t = ((i + 0.5) / Math.max(3, Math.round(long / 0.5)) - 0.5) * long;
        k.box(u + Math.cos(turn) * t, v + Math.sin(turn) * t, 0.1, 0.05, 0.05, 2.1, i % 3 === 0 ? p.iron : p.wood);
      }
    },
    jar: (u, v, r = 0.3, h = 1.0) => {
      const [x, z] = k.at(u, v);
      lathe(m, x, z, [[r * 0.45 / M, k.y(0)], [r / M, k.y(h * 0.4)], [r * 0.85 / M, k.y(h * 0.85)], [r * 0.5 / M, k.y(h)]], 8, p.terra);
    },
    stack: (u, v, w, d, h, color, courses = 6, turn = 0) => {
      const step = h / courses;
      for (let i = 0; i < courses; i++) k.box(u, v, i * step, w - (i % 2) * 0.12, d, step * 0.94, color, turn);
    },
    counter: (u, v, long, turn = 0) => {
      k.box(u, v, 0, long, 0.7, 0.95, p.plaster, turn);
      k.box(u, v, 0.95, long + 0.1, 0.8, 0.07, p.marble, turn);
      for (let i = 0; i < Math.max(1, Math.floor(long / 1.1)); i++) {
        const t = ((i + 0.5) / Math.max(1, Math.floor(long / 1.1)) - 0.5) * long;
        scene.jar(u + Math.cos(turn) * t, v + Math.sin(turn) * t, 0.22, 0.7);
      }
    },
    statue: (u, v, o) => {
      const { yawDeg = 0, baseM = 0, ...rest } = o;
      standingStatue(m, { ...rest, at: k.at(u, v), y: PLAN_FLOOR + baseM / M, yaw: k.heading(Math.cos((yawDeg * Math.PI) / 180), Math.sin((yawDeg * Math.PI) / 180)) });
    },
    throne: (u, v, heightM, yawDeg, o = {}) => {
      enthronedStatue(m, {
        at: k.at(u, v), y: PLAN_FLOOR + (o.baseM ?? 0) / M, yaw: k.heading(Math.cos((yawDeg * Math.PI) / 180), Math.sin((yawDeg * Math.PI) / 180)), heightM,
        body: o.body ?? p.marble, throne: p.marble, accent: p.gilt, ...(o.headgear && { headgear: o.headgear }),
        pedestalH: o.pedestalH ?? 0.6, pedestalStone: p.trav,
      });
    },
    faces: () => [{ faces: m.faces, labels }],
  };
  return scene;
}
