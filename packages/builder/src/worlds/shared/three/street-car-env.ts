// Ultra-smooth procedural street environment map (PMREM) for curved car clearcoat paint and dark glass:
// smooth sky glow on roof and bonnet (zero stepped edges), softly blurred canal-house and tree horizon,
// and the light street paving below the window line, which gives dark paint its sides.
import { CanvasTexture, EquirectangularReflectionMapping, PMREMGenerator, SRGBColorSpace, type Texture, type WebGLRenderer } from "three";

export function createStreetCarEnvMap(renderer: WebGLRenderer): Texture | null {
  if (typeof document === "undefined") return null;
  const w = 512, h = 256;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // 1. Continuous soft Dutch midday sky dome (upper hemisphere -> silky sky sheen on roof and bonnet)
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.50);
  sky.addColorStop(0.0, "#6fa4d8");
  sky.addColorStop(0.38, "#9fc6ea");
  sky.addColorStop(0.76, "#d2e3f2");
  sky.addColorStop(1.0, "#e6edf4");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.52);

  // Broad, ultra-smooth daylight sky glow (no hard disc edge so curved bonnets never show stepped banding)
  const sun = ctx.createRadialGradient(w * 0.34, h * 0.20, 8, w * 0.34, h * 0.20, 110);
  sun.addColorStop(0.0, "rgba(255,254,248,0.68)");
  sun.addColorStop(0.35, "rgba(255,253,245,0.34)");
  sun.addColorStop(0.72, "rgba(255,252,242,0.10)");
  sun.addColorStop(1.0, "rgba(255,252,242,0.0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h * 0.52);

  // 2. The sunlit paving in front of the car, darker close under it
  const gnd = ctx.createLinearGradient(0, h * 0.49, 0, h);
  gnd.addColorStop(0.0, "#b5b1a9");
  gnd.addColorStop(0.16, "#a39f97");
  gnd.addColorStop(0.50, "#7d7a74");
  gnd.addColorStop(1.0, "#4a4946");
  ctx.fillStyle = gnd;
  ctx.fillRect(0, h * 0.49, w, h * 0.51);

  // 3. Softly blurred Amsterdam canal-house row and muted tree canopy along horizon (softly mirrored in glass)
  ctx.save();
  ctx.filter = "blur(6px)";
  for (let x = 0; x < w; x += 24) {
    const seed = (x * 73 + 19) % 100;
    const bh = 20 + (seed % 22);
    ctx.fillStyle = seed % 3 === 0 ? "#7a6458" : seed % 3 === 1 ? "#66605f" : "#8d8379";
    ctx.fillRect(x, h * 0.51 - bh, 22, bh + 4);
    ctx.fillStyle = "rgba(218,228,238,0.36)";
    for (let wy = h * 0.51 - bh + 5; wy < h * 0.49; wy += 9) {
      ctx.fillRect(x + 4, wy, 5, 5.5);
      ctx.fillRect(x + 12, wy, 5, 5.5);
    }
  }
  for (let i = 0; i < 16; i++) {
    const tx = (i * 33 + 10) % w;
    const ty = h * (0.41 + (i % 3) * 0.02);
    const rx = 18 + (i % 4) * 6;
    const ry = 11 + (i % 3) * 4;
    ctx.fillStyle = i % 2 === 0 ? "rgba(104,116,92,0.42)" : "rgba(116,126,104,0.36)";
    ctx.beginPath();
    ctx.ellipse(tx, ty, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  return blurredEnv(renderer, canvas);
}

/** The same street after dark: a deep blue sky, lit windows in the house row and a few street lamps, for paint and glass to mirror. */
export function createStreetCarNightMap(renderer: WebGLRenderer): Texture | null {
  if (typeof document === "undefined") return null;
  const w = 512, h = 256, canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.5);
  sky.addColorStop(0, "#2b3754");
  sky.addColorStop(1, "#44557c");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.5);
  const ground = ctx.createLinearGradient(0, h * 0.5, 0, h);
  ground.addColorStop(0, "#525c72");
  ground.addColorStop(1, "#282d3a");
  ctx.fillStyle = ground;
  ctx.fillRect(0, h * 0.5, w, h * 0.5);
  ctx.filter = "blur(2px)";
  for (let x = 0; x < w; x += 32) {
    const seed = (x * 73 + 19) % 101, top = h * 0.5 - 30 - (seed % 16);
    ctx.fillStyle = "#2b3040";
    ctx.fillRect(x, top, 32, h * 0.5 - top);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 2; i++) {
      if ((seed + row * 7 + i * 5) % 5 > 1) continue;
      ctx.fillStyle = (seed + row) % 3 ? "#b08050" : "#b89a70";
      ctx.fillRect(x + 5 + i * 13, top + 5 + row * 11, 8, 7);
    }
  }
  for (const x of [58, 187, 330, 451]) {
    const lamp = ctx.createRadialGradient(x, h * 0.36, 1, x, h * 0.36, 13);
    lamp.addColorStop(0, "rgba(255,232,190,0.5)");
    lamp.addColorStop(0.4, "rgba(255,205,130,0.3)");
    lamp.addColorStop(1, "rgba(255,190,110,0)");
    ctx.fillStyle = lamp;
    ctx.fillRect(x - 14, h * 0.36 - 14, 28, 28);
  }
  return blurredEnv(renderer, canvas);
}

function blurredEnv(renderer: WebGLRenderer, canvas: HTMLCanvasElement): Texture {
  const tex = new CanvasTexture(canvas);
  tex.mapping = EquirectangularReflectionMapping;
  tex.colorSpace = SRGBColorSpace;
  tex.needsUpdate = true;
  const pmrem = new PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(tex).texture;
  tex.dispose();
  pmrem.dispose();
  return env;
}
