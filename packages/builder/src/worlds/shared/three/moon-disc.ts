// A moon disc in the three.js scene, on the far depth plane at the sky position of the lunar direction.
// Buildings drawn nearer hide it. The lit side faces the sun; a first-quarter moon is the half toward the sun.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, GLSL3, LessEqualDepth, Mesh, NoBlending, RawShaderMaterial, type Object3D } from "three";
import type { MoonLight } from "../layout/city-lighting.ts";
import { moonSkyPlace } from "../layout/moon-sky.ts";
import type { AxisView, Vec3 } from "../layout/scene-camera.ts";
import type { SceneFrame } from "./scene-frame.ts";

const VERT = `precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
out vec2 disc;
void main(){
  disc=position.xy;
  gl_Position=projectionMatrix*modelMatrix*vec4(position,1.0);
}`;

const FRAG = `precision highp float;
in vec2 disc;
uniform float phase;
out vec4 fragColor;
void main(){
  if(dot(disc,disc)>1.0) discard;
  float k=phase*2.0-1.0;
  float edge=-k*sqrt(max(0.0,1.0-disc.y*disc.y));
  if(disc.x<edge) discard;
  fragColor=vec4(0.90,0.93,1.0,1.0);
}`;

function circleGeometry(): BufferGeometry {
  const steps = 48;
  const positions: number[] = [];
  const index: number[] = [];
  positions.push(0, 0, 0);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    positions.push(Math.cos(a), Math.sin(a), 0);
    if (i > 0) index.push(0, i, i + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export class MoonDisc {
  private readonly geometry = circleGeometry();
  private readonly material = new RawShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    glslVersion: GLSL3,
    uniforms: { phase: { value: 1 } },
    side: DoubleSide,
    depthFunc: LessEqualDepth,
    depthTest: true,
    depthWrite: true,
    transparent: false,
    blending: NoBlending,
  });
  private readonly mesh = new Mesh(this.geometry, this.material);

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  materials(): readonly RawShaderMaterial[] {
    return [this.material];
  }

  // Puts the disc on the draw list when the moon is up, and records its screen place on the canvas.
  sync(frame: SceneFrame, list: Object3D[], canvas: HTMLCanvasElement): void {
    const moon = frame.lighting.moon;
    const place = moon?.visible ? moonSkyPlace(frame.view, moon) : null;
    if (!moon || !place || place.x < -0.02 || place.x > 1.02 || place.y < -0.02 || place.y > 1.02) {
      this.mesh.visible = false;
      delete canvas.dataset["moon"];
      delete canvas.dataset["moonPhase"];
      delete canvas.dataset["moonX"];
      delete canvas.dataset["moonY"];
      return;
    }
    const view = frame.view;
    const radius = (place.radius * view.w) / Math.max(view.scale, 1e-4);
    const sun = frame.lighting.sun?.direction;
    this.orient(view, moon, sun, radius, frame.reach);
    this.material.uniforms["phase"]!.value = moon.illuminated;
    this.mesh.visible = true;
    list.unshift(this.mesh);
    canvas.dataset["moon"] = "1";
    canvas.dataset["moonPhase"] = moon.illuminated.toFixed(4);
    canvas.dataset["moonX"] = (place.x * 100).toFixed(2);
    canvas.dataset["moonY"] = (place.y * 100).toFixed(2);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  private orient(view: AxisView, moon: MoonLight, sun: Vec3 | undefined, radius: number, reach: number): void {
    const sx = placeComponent(view, (sun ?? moon.direction), "right");
    const sy = placeComponent(view, (sun ?? moon.direction), "down");
    const len = Math.hypot(sx, sy) || 1;
    const ux = sx / len;
    const uy = sy / len;
    const axis = add(scale(view.right, ux), scale(view.down, uy));
    const bitan = add(scale(view.right, -uy), scale(view.down, ux));
    const ru = (placeX(view, moon) - view.ox) / Math.max(view.scale, 1e-4);
    const dv = (placeY(view, moon) - view.oy) / Math.max(view.scale, 1e-4);
    const far = -Math.max(reach, 1) * 0.86;
    const origin = add(add(scale(view.right, ru), scale(view.down, dv)), scale(view.front, far));
    const ax = scale(axis, radius);
    const by = scale(bitan, radius);
    const fz = view.front;
    this.mesh.matrix.set(
      ax[0], by[0], fz[0], origin[0],
      ax[1], by[1], fz[1], origin[1],
      ax[2], by[2], fz[2], origin[2],
      0, 0, 0, 1,
    );
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}

function placeComponent(view: AxisView, dir: Vec3, axis: "right" | "down"): number {
  return dot(dir, view[axis]);
}

function placeX(view: AxisView, moon: MoonLight): number {
  return (moonSkyPlace(view, moon)?.x ?? 0.5) * view.w;
}

function placeY(view: AxisView, moon: MoonLight): number {
  return (moonSkyPlace(view, moon)?.y ?? 0.4) * view.h;
}

function scale(v: Vec3, k: number): [number, number, number] {
  return [v[0] * k, v[1] * k, v[2] * k];
}

function add(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
