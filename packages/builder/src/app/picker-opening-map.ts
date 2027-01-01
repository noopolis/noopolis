import { openingPortraitZoom } from "@noopolis/model/orbit-camera";
import { layoutPreviewTones, minimapTones } from "@noopolis/ui";

export interface OpeningMap {
  narrow: number;
  wide: number;
  vertical: number;
  origin: [number, number];
  land: number[];
  water: number[][];
  roofs: number[][];
}

export function paintOpeningMap(canvas: HTMLCanvasElement, map: OpeningMap): void {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const context = canvas.getContext("2d");
  if (!width || !height || !context) return;
  const ratio = Math.min(2, devicePixelRatio || 1);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const scale = openingPortraitZoom(width, height) * Math.min(width * (width < 500 ? map.narrow : map.wide), height * map.vertical);
  context.setTransform(ratio * scale, 0, 0, ratio * scale, width * ratio / 2, height * ratio / 2);
  function polygon(points: readonly number[], fill: string): void {
    if (!context || points.length < 6) return;
    context.beginPath();
    context.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) context.lineTo(points[i]!, points[i + 1]!);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
  }
  polygon(map.land, minimapTones.dark.land);
  for (const shape of map.water) polygon(shape, minimapTones.dark.water);
  for (const shape of map.roofs) polygon(shape, layoutPreviewTones.roof);
  const [x, y] = map.origin;
  canvas.dataset["openingCamera"] = [scale, width / 2 + x * scale, height / 2 + y * scale].join(" ");
  canvas.dataset["openingOverview"] = "";
}
