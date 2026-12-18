// Shared GPU-instanced prototypes (TileProp) for classical street furniture and Roman/Attic insula details.
// Every instance of a prototype shares the exact same near/far Float32Array references so TileProps draws all
// visible instances across tiles in one InstancedBufferGeometry call (itemRoom = 16, rigid masonry shader path).
import { citySolids } from "../../../shared/layout/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TileProp } from "../../../shared/three/index.ts";
import { solidTriangles } from "./city-backdrop-landmarks.ts";
import { BackdropSink, rgb, type Rgb } from "./city-backdrop-sink.ts";
import { block, post } from "./city-detail-parts.ts";
import { cityPalette, type DetailPalette } from "./city-palettes.ts";

interface ModelPair { readonly near: Float32Array; readonly far: Float32Array }

const TIMBER = rgb("#6e4b30");
const SHUTTER = rgb("#563822");
const MARBLE = rgb("#ebe3d3");
const TRAVERTINE = rgb("#d9ceb8");
const STONE = rgb("#b9ae98");
const SOCLE = rgb("#aba08b");
const DARK_HOLE = rgb("#2b231c");
const BRONZE = rgb("#5d5847");
const FLAME: Rgb = [0.98, 0.72, -1 - 0.32];
const HOOD_WARM = rgb("#b66444");
const HOOD_DEEP = rgb("#944d35");
const LANTERN_SCALE = 0.56;

const cache = new Map<string, ModelPair>();

function cached(key: string, buildNear: (sink: BackdropSink) => void, buildFar: (sink: BackdropSink) => void): ModelPair {
  let pair = cache.get(key);
  if (!pair) {
    const nearSink = new BackdropSink(512), farSink = new BackdropSink(256);
    buildNear(nearSink);
    buildFar(farSink);
    pair = { near: nearSink.result(), far: farSink.result() };
    cache.set(key, pair);
  }
  return pair;
}

/** Outward yaw aligning local +Z to outward normal n and local +X along the wall edge. */
export const outwardYaw = (n: Point2): number => Math.atan2(-n[0], n[1]);

function buildClassicalLamp(city: string): ModelPair {
  const key = "classical-lamp:" + city;
  let pair = cache.get(key);
  if (pair) return pair;
  const solids = citySolids();
  const customLamp = cityPalette(city).lamp;
  if (customLamp) customLamp(solids, [0, 0, 0], LANTERN_SCALE);
  else {
    solids.box(0, 0, 0, 0.09, 1.35, 0.09, "#5d5847");
    solids.box(0, 1.35, 0, 0.16, 0.16, 0.16, { hex: "#f5b852", emissive: true });
  }
  const near = solidTriangles(solids, false, false);
  const farSink = new BackdropSink(128);
  post(farSink, 0, 0, 0, 0.045, 1.35 * LANTERN_SCALE, BRONZE);
  post(farSink, 0, 1.35 * LANTERN_SCALE, 0, 0.075, 0.14 * LANTERN_SCALE, FLAME);
  pair = { near, far: farSink.result() };
  cache.set(key, pair);
  return pair;
}

const rgbKey = (c: Rgb): string => `${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)}`;

/** Emits a GPU-instanced classical street fixture (lamp, bollard, bench, dolium). Returns true when handled. */
export function classicalStreetProp(
  sink: BackdropSink,
  kind: "lamp" | "bollard" | "bench" | "bin",
  x: number,
  y: number,
  z: number,
  yaw: number,
  city: string,
  d: DetailPalette,
): boolean {
  if (d.style !== "classical") return false;
  if (kind === "lamp") {
    const pair = buildClassicalLamp(city);
    sink.props.push({
      ...pair, at: [x, y, z], scale: 1, yaw: 0,
      masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1, keepFar: true },
    });
    return true;
  }
  if (kind === "bollard") {
    const pair = cached("classical-bollard:" + rgbKey(d.bollard), (s) => {
      post(s, 0, 0, 0, 0.11, 0.06, d.bollard);
      post(s, 0, 0.06, 0, 0.085, 0.30, d.bollard);
      post(s, 0, 0.36, 0, 0.095, 0.04, d.bollardCap);
    }, (s) => {
      post(s, 0, 0, 0, 0.09, 0.38, d.bollard);
    });
    sink.props.push({ ...pair, at: [x, y, z], scale: 1, yaw: 0, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1 } });
    return true;
  }
  if (kind === "bench") {
    const pair = cached("classical-bench:" + rgbKey(d.bollard), (s) => {
      for (const u of [-0.28, 0.28]) block(s, u, 0, 0, 0.09, 0.19, 0.22, d.bollard, 0);
      block(s, 0, 0.19, 0, 0.78, 0.055, 0.26, d.bollardCap, 0);
    }, (s) => {
      block(s, 0, 0, 0, 0.78, 0.24, 0.24, d.bollardCap, 0);
    });
    sink.props.push({ ...pair, at: [x, y, z], scale: 1, yaw, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1 } });
    return true;
  }
  const pair = cached("classical-dolium:" + rgbKey(d.bin), (s) => {
    post(s, 0, 0, 0, 0.17, 0.10, d.binLid);
    post(s, 0, 0.10, 0, 0.22, 0.24, d.bin);
    post(s, 0, 0.34, 0, 0.16, 0.05, d.binLid);
  }, (s) => {
    post(s, 0, 0, 0, 0.20, 0.38, d.bin);
  });
  sink.props.push({ ...pair, at: [x, y, z], scale: 1, yaw, masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1 } });
  return true;
}

/** Instanced Roman maenianum balcony (unit X in [-0.5, 0.5], Z outward [0, 0.36], stretched by width). */
export function classicalMaenianum(
  sink: BackdropSink, cx: number, y: number, cz: number, width: number, yaw: number, building: number,
): void {
  const d = 0.36;
  const pair = cached("classical-maenianum", (s) => {
    s.quad([-0.5, 0.08, 0], [0.5, 0.08, 0], [0.5, 0.08, d], [-0.5, 0.08, d], TIMBER, 1);
    s.quad([-0.5, 0, d], [0.5, 0, d], [0.5, 0.08, d], [-0.5, 0.08, d], TIMBER, 0.94);
    s.quad([-0.5, 0.28, d], [0.5, 0.28, d], [0.5, 0.36, d], [-0.5, 0.36, d], SHUTTER, 0.94);
    for (const frac of [-0.42, 0, 0.42]) {
      s.quad([frac - 0.03, -0.14, 0], [frac + 0.03, -0.14, 0], [frac + 0.03, 0, d * 0.78], [frac - 0.03, 0, d * 0.78], TRAVERTINE, 0.92);
    }
  }, (s) => {
    s.quad([-0.5, 0.08, 0], [0.5, 0.08, 0], [0.5, 0.08, d], [-0.5, 0.08, d], TIMBER, 1);
    s.quad([-0.5, 0, d], [0.5, 0, d], [0.5, 0.32, d], [-0.5, 0.32, d], SHUTTER, 0.94);
  });
  const prop: TileProp = {
    ...pair, at: [cx, y, cz], scale: 1, yaw, building,
    masonry: { length: width, riseX: 0, riseZ: 0, heightScale: 1 },
  };
  sink.props.push(prop);
}

/** Instanced terracotta taberna hood (unit X in [-0.5, 0.5], Z outward [0, 0.36], quantized to 2 tile tones). */
export function classicalTabernaHood(
  sink: BackdropSink, cx: number, y: number, cz: number, width: number, yaw: number, roof: Rgb, building: number,
): void {
  const warm = roof[0] > 0.62;
  const tone = warm ? HOOD_WARM : HOOD_DEEP, d = 0.36;
  const pair = cached(warm ? "classical-hood:warm" : "classical-hood:deep", (s) => {
    s.quad([-0.5, 0.12, 0], [0.5, 0.12, 0], [0.5, 0, d], [-0.5, 0, d], tone, 0.94);
    s.quad([-0.5, -0.06, d], [0.5, -0.06, d], [0.5, 0, d], [-0.5, 0, d], TIMBER, 0.92);
  }, (s) => {
    s.quad([-0.5, 0.12, 0], [0.5, 0.12, 0], [0.5, 0, d], [-0.5, 0, d], tone, 0.94);
  });
  sink.props.push({
    ...pair, at: [cx, y, cz], scale: 1, yaw, building,
    masonry: { length: width, riseX: 0, riseZ: 0, heightScale: 1 },
  });
}

/** Instanced travertine marcapiano stringcourse or Attic limestone socle band along a facade edge. */
export function classicalWallBand(
  sink: BackdropSink, cx: number, y: number, cz: number, length: number, height: number, out: number, yaw: number,
  tone: "travertine" | "socle", building: number,
): void {
  const color = tone === "travertine" ? TRAVERTINE : SOCLE;
  const pair = cached("classical-band:" + tone, (s) => {
    s.quad([-0.5, 0, out], [0.5, 0, out], [0.5, 1, out], [-0.5, 1, out], color, 0.95);
    s.quad([-0.5, 1, 0], [0.5, 1, 0], [0.5, 1, out], [-0.5, 1, out], color, 1);
  }, (s) => {
    s.quad([-0.5, 0, out], [0.5, 0, out], [0.5, 1, out], [-0.5, 1, out], color, 0.95);
  });
  sink.props.push({
    ...pair, at: [cx, y, cz], scale: 1, yaw, building,
    masonry: { length, riseX: 0, riseZ: 0, heightScale: height },
  });
}

/** Instanced peristyle column, pastas timber post, stone altar/herm, or Attic wellhead. */
export function classicalPillarProp(
  sink: BackdropSink, x: number, y: number, z: number, hw: number, height: number,
  tone: "marble" | "timber" | "stone" | "well", building: number,
): void {
  const color = tone === "marble" ? MARBLE : tone === "timber" ? TIMBER : STONE;
  const pair = cached("classical-pillar:" + tone, (s) => {
    s.quad([-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1], color, 0.96);
    s.quad([1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1], color, 0.92);
    s.quad([1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1], color, 0.94);
    s.quad([-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1], color, 0.94);
    if (tone === "well") s.quad([-0.68, 1.02, -0.68], [0.68, 1.02, -0.68], [0.68, 1.02, 0.68], [-0.68, 1.02, 0.68], DARK_HOLE, 1);
    else s.quad([-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], color, 1);
  }, (s) => {
    s.quad([-1, 0, 1], [1, 0, 1], [1, 1, 1], [-1, 1, 1], color, 0.96);
    s.quad([1, 0, -1], [-1, 0, -1], [-1, 1, -1], [1, 1, -1], color, 0.92);
    s.quad([1, 0, 1], [1, 0, -1], [1, 1, -1], [1, 1, 1], color, 0.94);
    s.quad([-1, 0, -1], [-1, 0, 1], [-1, 1, 1], [-1, 1, -1], color, 0.94);
  });
  sink.props.push({
    ...pair, at: [x, y, z], scale: hw, yaw: 0, building,
    masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: height / hw },
  });
}
