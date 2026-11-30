import { robotHardware } from "../layout/robot-hardware.ts";
import type { RobotHardware } from "../layout/robot-hardware.ts";
import { drawRobot } from "./robot-portrait.ts";
import type { Look } from "./robot-paint.ts";
import { robotFaces } from "../../../ui/index.ts";

const selector = "canvas[data-robot]";
const neutralPortraits = new Map<string, HTMLCanvasElement>();
const hardware = new WeakMap<HTMLCanvasElement, RobotHardware>();
let watching = false;

// A neutral portrait can be reused by the cast, canvas and every group membership.
export function neutralFace(id: string, size: number, design?: RobotHardware): HTMLCanvasElement {
  const key = size + "/" + id;
  const cached = neutralPortraits.get(key);
  if (cached) return cached;
  const image = document.createElement("canvas");
  image.width = image.height = size;
  const ctx = image.getContext("2d");
  if (ctx) drawRobot(ctx, design || robotHardware(id));
  const oldest = neutralPortraits.keys().next();
  if (neutralPortraits.size >= 48 && !oldest.done) neutralPortraits.delete(oldest.value);
  neutralPortraits.set(key, image);
  return image;
}

function paintNeutral(canvas: HTMLCanvasElement): void {
  const image = neutralFace(canvas.dataset.robot ?? "", canvas.width, hardware.get(canvas));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
}

function relativeLook(position: number, start: number, length: number): number {
  const offset = (position - start - length / 2) / (length * 0.6);
  return Math.round(Math.max(-1, Math.min(1, offset)) * 24) / 24;
}

interface Pointer { x: number; y: number; target: Element | null }

function watchGaze(): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastFaces = new Map<HTMLCanvasElement, Look>();
  let pointer: Pointer | null = null;
  let frame = 0;
  function paint(): void {
    frame = 0;
    const faces = new Map<HTMLCanvasElement, Look>();
    if (pointer?.target?.isConnected && !reduceMotion.matches) {
      const tile = pointer.target.closest(
        ".avatar, .mini-face, .actor-select, .shared-node, .member-row, .directory-card, .cast-btn, .form-robot",
      );
      const hero = document.querySelector<HTMLCanvasElement>(".hero-art " + selector);
      for (const face of [tile?.querySelector<HTMLCanvasElement>(selector), hero]) {
        const design = face && hardware.get(face);
        if (!face?.isConnected || !design || faces.has(face)) continue;
        const rect = face.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const x = relativeLook(pointer.x, rect.left, rect.width);
        const y = relativeLook(pointer.y, rect.top, rect.height);
        const previous = lastFaces.get(face);
        faces.set(face, { x, y });
        const ctx = face.getContext("2d");
        if (ctx && (x !== previous?.x || y !== previous?.y)) drawRobot(ctx, design, { x, y });
      }
    }
    for (const face of lastFaces.keys()) if (face.isConnected && !faces.has(face)) paintNeutral(face);
    lastFaces = faces;
  }
  function schedule(point: Pointer | null): void {
    pointer = point;
    if (!frame) frame = requestAnimationFrame(paint);
  }
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch" || reduceMotion.matches) return;
      schedule({ x: event.clientX, y: event.clientY, target: event.target instanceof Element ? event.target : null });
    },
    { passive: true },
  );
  document.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) schedule(null);
  });
  window.addEventListener("blur", () => schedule(null));
  reduceMotion.addEventListener("change", () => schedule(null));
}

export function drawRobotAvatar(canvas: HTMLCanvasElement): void {
  if (!robotFaces) return;
  const size = canvas.closest(".hero-art, .directory-card, .edition-portrait") ? 384 : 144;
  canvas.width = canvas.height = size;
  hardware.set(canvas, robotHardware(canvas.dataset.robot ?? ""));
  paintNeutral(canvas);
  if (!watching) {
    watchGaze();
    watching = true;
  }
}

export function drawRobotAvatars(root: ParentNode): void {
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>(selector)) drawRobotAvatar(canvas);
}
