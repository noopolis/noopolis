// A moon disc in world space, along the lunar direction from the eye. Turning away moves it off screen.
// Buildings between the eye and the disc hide it. The lit side faces the sun.
import { BufferGeometry, DoubleSide, Float32BufferAttribute, GLSL3, LessEqualDepth, Mesh, NoBlending, RawShaderMaterial, type Object3D } from "three";
import type { AxisView, Vec3 } from "../layout/index.ts";
import { MOON_MARGIN, MOON_RADIUS, moonShine, moonSurface } from "./moon-surface.ts";
import type { SceneFrame } from "./scene-frame.ts";

const DISTANCE = 150;
const RADIUS = 7.2;
const SKY_RADIUS = DISTANCE * Math.tan(.53 * Math.PI / 360);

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
    depthWrite: false,
    transparent: false,
    blending: NoBlending,
  });
  private readonly surface = moonSurface(VERT);
  private readonly mesh = new Mesh<BufferGeometry, RawShaderMaterial>(this.geometry, this.material);

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  materials(detailed: boolean): readonly RawShaderMaterial[] {
    return [detailed ? this.surface : this.material];
  }

  sync(frame: SceneFrame, list: Object3D[], canvas: HTMLCanvasElement, detailed = false): void {
    const moon = frame.lighting.moon;
    const placed = moon?.visible ? placeOnSky(frame.view, moon.direction) : null;
    if (!moon || !placed) {
      this.mesh.visible = false;
      delete canvas.dataset["moon"];
      delete canvas.dataset["moonPhase"];
      delete canvas.dataset["moonX"];
      delete canvas.dataset["moonY"];
      return;
    }
    const [xAxis, yAxis] = litAxes(moon.direction, frame.lighting.sun?.direction ?? moon.direction);
    const radius = frame.backdrop?.venue ? SKY_RADIUS * (detailed ? MOON_MARGIN : 1)
      : detailed ? DISTANCE * MOON_RADIUS * MOON_MARGIN : RADIUS;
    this.mesh.matrix.set(
      xAxis[0] * radius, yAxis[0] * radius, moon.direction[0], placed.origin[0],
      xAxis[1] * radius, yAxis[1] * radius, moon.direction[1], placed.origin[1],
      xAxis[2] * radius, yAxis[2] * radius, moon.direction[2], placed.origin[2],
      0, 0, 0, 1,
    );
    this.mesh.matrixWorldNeedsUpdate = true;
    const { uniforms } = this.mesh.material = detailed ? this.surface : this.material;
    uniforms["phase"]!.value = moon.illuminated;
    if (detailed) {
      const pole = moon.north ?? [0, 1, 0], nx = dot(pole, xAxis), ny = dot(pole, yAxis), n = Math.hypot(nx, ny) || 1;
      uniforms["north"]!.value = [nx / n, ny / n];
      uniforms["light"]!.value = moonShine(frame.lighting);
    }
    this.mesh.visible = true;
    list.push(this.mesh);
    canvas.dataset["moon"] = "1";
    canvas.dataset["moonPhase"] = moon.illuminated.toFixed(4);
    canvas.dataset["moonX"] = ((placed.x / frame.view.w) * 100).toFixed(2);
    canvas.dataset["moonY"] = ((placed.y / frame.view.h) * 100).toFixed(2);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.surface.dispose();
  }
}

function placeOnSky(view: AxisView, direction: Vec3): { origin: Vec3; x: number; y: number } | null {
  const eye = view.perspective?.eye;
  const focal = view.perspective?.focal;
  if (!eye || !focal) return null;
  const at: Vec3 = [eye[0] ?? 0, eye[1] ?? 0, eye[2] ?? 0];
  const origin: Vec3 = [
    at[0] + direction[0] * DISTANCE,
    at[1] + direction[1] * DISTANCE,
    at[2] + direction[2] * DISTANCE,
  ];
  const depth = dot(at, view.front) - dot(origin, view.front);
  if (depth < 0.08 || depth > 240) return null;
  const hit = {
    x: view.w / 2 + (dot(origin, view.right) - dot(at, view.right)) * focal / depth,
    y: view.h / 2 + (dot(origin, view.down) - dot(at, view.down)) * focal / depth,
  };
  if (!Number.isFinite(hit.x) || !Number.isFinite(hit.y)) return null;
  if (hit.x < -40 || hit.x > view.w + 40 || hit.y < -40 || hit.y > view.h + 40) return null;
  return { origin, x: hit.x, y: hit.y };
}

// Local +x points at the sun in the moon's plane, so the shader's lit half faces the sun.
function litAxes(moonDir: Vec3, sun: Vec3): [Vec3, Vec3] {
  const along = dot(sun, moonDir);
  let x: Vec3 = [sun[0] - moonDir[0] * along, sun[1] - moonDir[1] * along, sun[2] - moonDir[2] * along];
  let len = Math.hypot(x[0], x[1], x[2]);
  if (len < 1e-4) {
    x = [-moonDir[2], 0, moonDir[0]];
    len = Math.hypot(x[0], x[1], x[2]) || 1;
  }
  x = [x[0] / len, x[1] / len, x[2] / len];
  const y: Vec3 = [
    moonDir[1] * x[2] - moonDir[2] * x[1],
    moonDir[2] * x[0] - moonDir[0] * x[2],
    moonDir[0] * x[1] - moonDir[1] * x[0],
  ];
  return [x, y];
}
