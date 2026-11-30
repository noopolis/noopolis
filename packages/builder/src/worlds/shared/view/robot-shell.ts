import { box, gradient, oval, shape, screw } from "./robot-paint.ts";
import type { Chassis, robotTones } from "../layout/robot-hardware.ts";

// The four enamel shades of one finish, light to dark.
export type Tone = (typeof robotTones)[number];

export function shoulders(c: CanvasRenderingContext2D, tone: Tone, chassis: Chassis): void {
  const rubber = gradient(c, 75, 148, 124, 174, [
    [0, "#8e9b96"],
    [0.3, "#364345"],
    [0.65, "#202c2e"],
    [1, "#55605b"],
  ]);
  box(c, 81, 144, 38, 34, 8, rubber, "#172124", 2);
  for (let y = 151; y < 174; y += 5) box(c, 82, y, 36, 2, 1, "#162426");
  if (chassis === "armoured") {
    shape(
      c,
      "M8 206L12 181Q16 171 34 166L65 158L79 163L84 174L115 174L122 161L136 158L170 166Q188 170 190 184L193 206Z",
      gradient(c, 42, 156, 150, 209, [
        [0, tone[0]],
        [0.34, tone[1]],
        [1, tone[3]],
      ]),
      "#26383c",
      3,
    );
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side === -1 ? 46 : 154, 176);
      c.scale(side, 1);
      shape(c, "M-12 -10L5 -14L23 -6L30 8L22 14L-9 9Z", tone[1], "#455352", 2);
      shape(c, "M-9 -8L5 -11L19 -4", null, tone[0], 2);
      screw(c, 16, 5);
      c.restore();
    }
    box(c, 78, 183, 44, 10, 3, "#294142", tone[0], 1.3);
    for (let i = 0; i < 6; i++) box(c, 82 + i * 6, 186, 3, 4, 0.8, "#a0bcb0");
    return;
  }
  if (chassis === "scout") {
    shape(
      c,
      "M52 206L59 185Q64 173 80 169L90 177L110 177L121 167Q137 173 144 184L151 206Z",
      gradient(c, 75, 165, 124, 205, [
        [0, tone[0]],
        [0.45, tone[1]],
        [1, tone[3]],
      ]),
      "#2e4142",
      2,
    );
    shape(c, "M82 175L98 193L116 174", null, tone[3], 2);
    oval(c, 100, 188, 3, 3, "#cce5d5", "#52645f", 1.2);
    return;
  }
  shape(
    c,
    "M35 205Q37 187 55 179L78 169Q100 178 123 169L145 179Q167 188 170 205Z",
    gradient(c, 61, 172, 140, 211, [
      [0, tone[1]],
      [0.45, tone[2]],
      [1, tone[3]],
    ]),
    "#273436",
    2,
  );
  shape(c, "M58 181Q78 188 99 188Q123 188 142 180M53 187L49 199M147 186L152 200", null, "#596765", 1.6);
  box(c, 92, 187, 17, 5, 2, "#314340");
  box(c, 94, 188, 4, 2.25, 1, "#afd6c7");
}
export function bumpers(c: CanvasRenderingContext2D, tone: Tone): void {
  for (const x of [16, 166]) {
    box(c, x, 78, 18, 58, 6, tone[3], "#26383b", 2);
    for (let y = 86; y < 128; y += 9) box(c, x + 3, y, 12, 3, 1.5, tone[2]);
  }
}

function mast(c: CanvasRenderingContext2D, base: number, top: number, tipY: number, tone: Tone): void {
  c.beginPath();
  c.moveTo(base, 53);
  c.lineTo(top, tipY);
  c.strokeStyle = "#253639";
  c.lineWidth = 6;
  c.stroke();
  c.strokeStyle = tone[0];
  c.lineWidth = 2.4;
  c.stroke();
  oval(c, top, tipY, 5, 5, tone[1], "#314344", 1.6);
  oval(c, top - 1, tipY - 1, 1.8, 1.8, "#eff4db");
}
export function antenna(c: CanvasRenderingContext2D, which: number, tone: Tone): void {
  if (which >= 4) {
    mast(c, 63, which === 6 ? 46 : 54, which === 5 ? 24 : 15, tone);
    mast(c, 139, which === 6 ? 154 : 146, which === 4 ? 26 : 17, tone);
    if (which === 5) mast(c, 100, 98, 9, tone);
    return;
  }
  if (which === 3) {
    shape(c, "M129 51L135 35Q137 28 143 32L145 48Z", tone[2], "#38484a", 2);
    box(c, 138, 33, 4, 7, 2, "#d4e2cc");
    return;
  }
  const left = which === 1;
  const x = left ? 62 : which === 0 ? 122 : 102,
    tipX = left ? 48 : which === 0 ? 137 : 104,
    tipY = which === 2 ? 19 : 24;
  c.beginPath();
  c.moveTo(x, 53);
  c.lineTo(tipX, tipY);
  c.strokeStyle = "#233539";
  c.lineWidth = 6;
  c.stroke();
  c.strokeStyle = "#c9cfb9";
  c.lineWidth = 2;
  c.stroke();
  oval(c, tipX, tipY, which === 2 ? 7 : 5, 5, "#354444", "#99a59c", 1.4);
  oval(c, tipX - 0.6, tipY - 1, which === 2 ? 4.4 : 2.7, 2.2, "#c1ebcd");
  box(c, x - 7, 43, 14, 7, 3, tone[2], "#485452", 1.2);
}
export function ears(c: CanvasRenderingContext2D, which: number, tone: Tone): void {
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side === -1 ? 23 : 177, 104);
    c.scale(side, 1);
    box(c, -5, -15, 11, 32, 4, "#243236", "#172125", 2);
    if (which === 0) {
      box(c, 1, -19, 10, 36, 5, tone[2], "#455352", 1.7);
      box(c, 6, -13, 2.5, 23, 1, "#7a8780");
    } else if (which === 1) {
      oval(c, 1, 0, 10, 21, tone[2], "#415050", 2);
      oval(c, 4, 0, 4.1, 13, "#364546");
      oval(c, 5, -3, 1, 5, "#b4c7bc");
    } else {
      shape(c, "M-2 -18L10 -26Q13 -27 13 -20L9 16L0 21Z", tone[1], "#405051", 2);
      shape(c, "M5 -11L9 -14M4 -4L8 -7M4 3L7 0", null, tone[3], 1.3);
    }
    c.restore();
  }
}
