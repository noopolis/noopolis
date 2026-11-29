import { drawRobot, robotHardware } from "./robot-design.js";

export const robotFaces = typeof location !== "undefined" && new URLSearchParams(location.search).get("faces") !== "portraits";

const selector = "canvas[data-robot]";
const neutralPortraits = new Map();
const hardware = new WeakMap();
let watching = false;

// A neutral portrait can be reused by the cast, canvas and every group membership.
export function neutralFace(id, size, design) {
  const key = size + "/" + id;
  if (neutralPortraits.has(key)) return neutralPortraits.get(key);
  const image = document.createElement("canvas");
  image.width = image.height = size;
  drawRobot(image.getContext("2d"), design || robotHardware(id));
  if (neutralPortraits.size >= 48) neutralPortraits.delete(neutralPortraits.keys().next().value);
  neutralPortraits.set(key, image);
  return image;
}

function paintNeutral(canvas) {
  const image = neutralFace(canvas.dataset.robot, canvas.width, hardware.get(canvas));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0);
}

function relativeLook(position, start, length) {
  const offset = (position - start - length / 2) / (length * 0.6);
  return Math.round(Math.max(-1, Math.min(1, offset)) * 24) / 24;
}

function watchGaze() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let lastFaces = new Map();
  let pointer = null;
  let frame = 0;
  function paint() {
    frame = 0;
    const faces = new Map();
    if (pointer?.target?.isConnected && !reduceMotion.matches) {
      const tile = pointer.target.closest(
        ".avatar, .mini-face, .actor-select, .shared-node, .member-row, .directory-card, .cast-btn, .form-robot",
      );
      const hero = document.querySelector(".hero-art " + selector);
      for (const face of [tile?.querySelector(selector), hero]) {
        if (!face?.isConnected || !hardware.has(face) || faces.has(face)) continue;
        const rect = face.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const x = relativeLook(pointer.x, rect.left, rect.width);
        const y = relativeLook(pointer.y, rect.top, rect.height);
        const previous = lastFaces.get(face);
        faces.set(face, { x, y });
        if (x !== previous?.x || y !== previous?.y) drawRobot(face.getContext("2d"), hardware.get(face), { x, y });
      }
    }
    for (const face of lastFaces.keys()) if (face.isConnected && !faces.has(face)) paintNeutral(face);
    lastFaces = faces;
  }
  function schedule(point) {
    pointer = point;
    if (!frame) frame = requestAnimationFrame(paint);
  }
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch" || reduceMotion.matches) return;
      schedule({ x: event.clientX, y: event.clientY, target: event.target });
    },
    { passive: true },
  );
  document.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) schedule(null);
  });
  window.addEventListener("blur", () => schedule(null));
  reduceMotion.addEventListener("change", () => schedule(null));
}

export function drawRobotAvatar(canvas) {
  if (!robotFaces) return;
  const size = canvas.closest(".hero-art, .directory-card, .edition-portrait") ? 384 : 144;
  canvas.width = canvas.height = size;
  hardware.set(canvas, robotHardware(canvas.dataset.robot));
  paintNeutral(canvas);
  if (!watching) {
    watchGaze();
    watching = true;
  }
}

export function drawRobotAvatars(root) {
  for (const canvas of root.querySelectorAll(selector)) drawRobotAvatar(canvas);
}
