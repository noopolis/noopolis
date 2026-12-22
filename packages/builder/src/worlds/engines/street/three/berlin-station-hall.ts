import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";
import { BAY, BAYS, WEST, columns, metres, stationPoint as at, stationYaw } from "./berlin-friedrichstrasse.ts";

const IRON = rgb("#323738"), STEEL = rgb("#52595a"), EDGE = rgb("#757b78");
const LINING = rgb("#c0b9a6"), SOFFIT = rgb("#9a9587"), STONE = rgb("#827e75");
const COPPER = rgb("#7a7667"), WHITE = rgb("#f8f2de"), BLUE = rgb("#102e55");
const LAMP: Rgb = [1, 0.94, -1.79];

// Fractions of the half-span from the eaves to the ridge. A steep curved
// haunch carries the shallower, straight roof lights above the island.
const profile = [[0, 7.65], [0.07, 8.86], [0.18, 9.84], [0.32, 10.51],
  [0.4, 10.78], [0.78, 11.72], [1, 12.27]] as const;

function rib(sink: BackdropSink, u: number, v: number, centre: number, regional: boolean): void {
  const corner = (i: number, du: number, dy: number) => {
    const [f, h] = profile[i]!;
    return at(u + du, v + (centre - v) * f, h + dy + (regional ? 0.54 * f : 0));
  };
  for (let i = 1; i < profile.length; i++) {
    // Deep web with a wider flange along the bottom edge.
    sink.quad(corner(i - 1, 0, 0), corner(i, 0, 0), corner(i, 0, -0.5), corner(i - 1, 0, -0.5), STEEL);
    sink.quad(corner(i - 1, -0.14, -0.5), corner(i - 1, 0.14, -0.5),
      corner(i, 0.14, -0.5), corner(i, -0.14, -0.5), IRON);
  }
  sink.quad(at(u, v, 5.3), at(u, v, 7.2), corner(2, 0, -0.45), corner(1, 0, -0.9), IRON);
}

function roof(sink: BackdropSink, u: number, v: number, centre: number, next: number, mid: number, regional: boolean): void {
  const point = (i: number, t: number, dy = 0): Point3 => {
    const [f, h] = profile[i]!;
    const start = v + (centre - v) * f, end = next + (mid - next) * f;
    return at(u + BAY * t, start + (end - start) * t, h + dy + (regional ? 0.54 * f : 0));
  };
  // Solid outer panels give shade. Leave clear panes between glazing bars
  // so daylight and the actual sky come through the lantern.
  for (let i = 1; i < profile.length; i++) {
    if (i <= 4) sink.quad(point(i - 1, 0), point(i, 0), point(i, 1), point(i - 1, 1), i === 1 ? SOFFIT : LINING);
    else for (let j = 1; j < 6; j++) {
      const t = j / 6;
      sink.quad(point(i - 1, t), point(i, t), point(i, t + 0.009), point(i - 1, t + 0.009), STEEL);
    }
    sink.quad(point(i, 0), point(i, 1), point(i, 1, -0.14), point(i, 0, -0.14), IRON);
  }
  beam(sink, point(3, 0, -0.52), point(3, 1, -0.52), metres(0.13), STEEL);
  if (!regional) {
    // Enclosed conduit with two short suspensions for each strip luminaire.
    beam(sink, point(3, 0, -0.7), point(3, 1, -0.7), metres(0.055), COPPER);
    for (const t of [0.34, 0.66]) beam(sink, point(3, t, -0.55), point(3, t, -0.94), metres(0.04), STEEL);
    beam(sink, point(3, 0.3, -0.94), point(3, 0.7, -0.94), metres(0.15), STEEL);
    beam(sink, point(3, 0.31, -1.04), point(3, 0.69, -1.04), metres(0.08), LAMP);
  }
}

function windowBay(sink: BackdropSink, u: number, v: number, next: number): void {
  const pt = (t: number, h: number) => at(u + BAY * t, v + (next - v) * t, h);
  sink.quad(pt(0, 0.4), pt(1, 0.4), pt(1, 1.16), pt(0, 1.16), STEEL);
  for (const h of [1.16, 3.35, 5.56, 7.62]) {
    const d = h === 5.56 ? 0.065 : 0.04;
    sink.quad(pt(0, h - d), pt(1, h - d), pt(1, h + d), pt(0, h + d), IRON);
  }
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    if (i % 5 === 0) beam(sink, pt(t, 1.16), pt(t, 7.62), metres(0.095), STEEL);
    else sink.quad(pt(t, 1.16), pt(t, 7.62), pt(t + 0.005, 7.62), pt(t + 0.005, 1.16), STEEL);
  }
}

function pier(sink: BackdropSink, u: number, v: number, divider: boolean): void {
  const [x, y, z] = at(u, v, -0.22);
  block(sink, x, y, z, metres(0.84), metres(1.02), metres(0.84), STONE, stationYaw);
  beam(sink, at(u, v, 0.8), at(u, v, 7.7), metres(0.39), STEEL);
  for (const side of [-1, 1]) {
    const [px, py, pz] = at(u, v + side * 0.2, 0.8);
    block(sink, px, py, pz, metres(0.52), metres(6.82), metres(0.045), IRON, stationYaw);
  }
  if (!divider) return;
  // Rainwater leaders along the valley of the two barrels.
  beam(sink, at(u + 0.32, v, 7.62), at(u + 0.32, v, 1.4), metres(0.13), EDGE);
  beam(sink, at(u + 0.32, v, 1.4), at(u + 0.6, v, 0.8), metres(0.13), EDGE);
}

// Suspended double-sided platform number and a round enamel clock.
function clock(sink: BackdropSink, u: number, v: number): void {
  const p = (a: number, b: number, depth = 0) => at(u + depth, v + a, 5.5 + b);
  for (const offset of [-0.5, 0.5]) beam(sink, p(offset, 0.41), p(offset, 6.72), metres(0.045), STEEL);
  const polar = (i: number, r: number, depth = 0) =>
    p(-0.5 - r * Math.sin(i * Math.PI / 30), r * Math.cos(i * Math.PI / 30), depth);
  for (let i = 0; i < 60; i += 2.5) {
    sink.triangle(p(-0.5, 0), polar(i, 0.39), polar(i + 2.5, 0.39), WHITE);
    sink.quad(polar(i, 0.39), polar(i, 0.44), polar(i + 2.5, 0.44), polar(i + 2.5, 0.39), IRON);
  }
  sink.quad(p(0.05, -0.42), p(0.91, -0.42), p(0.91, 0.42), p(0.05, 0.42), BLUE);
  // Print the marks clear of the face and orient them for each approach.
  for (const side of [-1, 1]) {
    const depth = side * 0.025;
    for (let i = 0; i < 60; i += 5) {
      sink.quad(polar(i - 0.35, 0.31, depth), polar(i - 0.35, 0.39, depth),
        polar(i + 0.35, 0.39, depth), polar(i + 0.35, 0.31, depth), IRON);
    }
    beam(sink, p(-0.5, 0, depth), polar(side * 28, 0.21, depth), metres(0.04), IRON);
    beam(sink, p(-0.5, 0, depth), polar(side * 45, 0.32, depth), metres(0.03), IRON);
    // From the east, increasing transverse coordinates go to screen left.
    const number = (a: number, b: number) => p(0.48 - side * a, b, depth);
    for (const [a, b, d, e] of [[-0.18, 0.22, 0.18, 0.29], [-0.18, -0.29, -0.11, 0.22],
      [-0.11, -0.29, 0.18, -0.22], [0.11, -0.22, 0.18, 0.035], [-0.11, -0.035, 0.11, 0.035]] as const) {
      sink.quad(number(a, b), number(d, b), number(d, e), number(a, e), WHITE);
    }
  }
}

// Each of the two mapped islands owns its roof. The shared valley, piers
// and regional wire hangers belong to the wider southern hall.
export function stationHall(sink: BackdropSink, regional: boolean): void {
  const n = regional ? 1 : 0, outer = regional ? 2 : 0;
  for (let i = 0; i <= BAYS; i++) {
    const u = WEST + i * BAY, row = columns(u), next = columns(u + BAY);
    pier(sink, u, row[outer], false);
    if (regional) {
      pier(sink, u, row[1], true);
      if (i % 2 === 0) beam(sink, at(u, row[1], 7.43), at(u, row[2], 7.43), metres(0.2), IRON);
    }
    const centre = (row[n] + row[n + 1]!) / 2, mid = (next[n] + next[n + 1]!) / 2;
    if (!regional && (i === 8 || i === 15)) clock(sink, u, centre);
    for (const k of [n, n + 1]) {
      rib(sink, u, row[k]!, centre, regional);
      if (i < BAYS) roof(sink, u, row[k]!, centre, next[k]!, mid, regional);
    }
    if (i === BAYS) break;
    windowBay(sink, u, row[outer], next[outer]);
    if (regional) {
      beam(sink, at(u, row[1], 7.61), at(u + BAY, next[1], 7.61), metres(0.32), STEEL);
      beam(sink, at(u, row[1], 0.49), at(u + BAY, next[1], 0.49), metres(0.71), STONE);
    }
  }
}
