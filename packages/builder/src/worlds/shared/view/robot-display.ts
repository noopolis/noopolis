// @ts-nocheck
import { box } from "./robot-paint.ts";

const faces = {
  matrix: [
    "...............",
    "..##.......##..",
    "..##.......##..",
    "...............",
    "....#.....#....",
    ".....#####.....",
    "...............",
  ],
  signal: [
    "...............",
    "......#........",
    "...#..#..#.....",
    ".#.##.##.##.#..",
    ".#############.",
    "...............",
    ".....#####.....",
  ],
};
const phosphors = [
  ["#acf6df", "#285450"],
  ["#ffd68b", "#58442c"],
  ["#b4dbff", "#344a61"],
];
export function dotScreen(c, display, color, look) {
  const pattern = faces[display],
    [on, off] = phosphors[color];
  c.save();
  for (let row = 0; row < pattern.length; row++) {
    for (let col = 0; col < pattern[row].length; col++) {
      // A matrix changes illuminated cells in whole steps as the pointer passes.
      const move = display === "matrix" && row < 4 ? Math.round(look.x) : 0;
      const shiftY = display === "matrix" && row < 4 ? Math.round(look.y * 0.65) : 0;
      const line = pattern[row - shiftY] || "";
      const lit = line[col - move] === "#";
      box(c, 52 + col * 6.55, 81 + row * 7.7, 4.9, 5.7, 1.25, lit ? on : off);
    }
  }
  c.restore();
}
