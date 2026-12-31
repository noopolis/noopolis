// Keeps the picture of the still city, its colour and depth, while the camera rests over a running one, so a frame draws
// only what moves over it. The still city is most of the work of a sharp picture. Whatever the picture shows is compared
// before each use: another camera, size, tile, model, texture or shadow map, or a jump of the light, draws it anew at
// once; the slow drift of the sun, the clouds and the water within REFRESH_MS. Wide views only: nearer than that, bodies
// throw shadows on the still city and leaves and water visibly move.
import type { AxisCamera } from "./axis-camera.ts";
import type { LayerDraw, SceneFrame, SceneLighting } from "./scene-frame.ts";
import {
  AlwaysDepth, BufferAttribute, BufferGeometry, DepthStencilFormat, DepthTexture, GLSL3, Mesh, NearestFilter, NoBlending, OrthographicCamera, RawShaderMaterial,
  Scene, UnsignedInt248Type, WebGLRenderTarget, type Color, type InstancedBufferGeometry, type Light, type Material, type MeshStandardMaterial,
  type Object3D, type Texture, type WebGLRenderer,
} from "three";

/** The longest the still city may lag behind the light, and the time without use after which its picture goes. */
export const REFRESH_MS = 500, FREE_MS = 3000;
/** The most pixels a kept picture may have: 12 bytes each, 65 MiB. A larger one is drawn whole each time. */
const MOST_PIXELS = Math.floor(65 * 2 ** 20 / 12);
/** Whether a picture of this many pixels is small enough to keep. */
export const mayKeep = (pixels: number): boolean => pixels <= MOST_PIXELS;
/** Units across the view from which on the still city is kept; nearer, bodies throw shadows and leaves visibly move. */
const WIDE = 320;
/** How long no patrol has flashed before the still city is kept: a little over the pulse of its lights (emergency-traffic.ts). */
export const DARK_MS = 600;
/** A step of the light that shows at once: half a level of an 8 bit colour is .002. */
const JUMP = .02;
/** What moves by itself in a still picture; it follows every REFRESH_MS. The light of a patrol (`beacons`) stands here for
 *  the day, when it lights nothing: see `flashes`. */
const CLOCKS = new Set(["waterClock", "treeClock", "waterWakes", "bodyPoses", "beacons", "skyShadowFrame", "skyShadowSlope"]);
/** Its picture is painted anew as the sun moves on, some times a second. A jump of the sun shows in `skySun`, too. */
const SKY = "skyTable";

const vertexShader = "precision highp float;\nin vec3 position;\nvoid main(){ gl_Position=vec4(position.xy,0.0,1.0); }";
const fragmentShader = `precision highp float;
precision highp sampler2D;
uniform sampler2D tColour, tDepth;
layout(location=0) out vec4 colour;
void main(){
  ivec2 at=ivec2(gl_FragCoord.xy);
  colour=texelFetch(tColour,at,0);
  gl_FragDepth=texelFetch(tDepth,at,0).r;
}`;

/** What the last picture of the page did: whether a still city is kept in this view, and whether an older one stood in. */
export const stillCity = { keeps: false, stood: false };

/** A model that stands in the city as a building does, such as the Colosseum: whole, and with a new version when it changes. */
export const isStanding = ({ alpha, bodies, cutHeight, fade = 1, indoor, version }: LayerDraw): boolean =>
  alpha === 1 && fade === 1 && !bodies.length && cutHeight === undefined && !indoor && version !== undefined;

/** Whether this frame's still city may be kept: a wide view of the whole city, with nothing cut open, fading or arriving. */
export function keepsStill(frame: SceneFrame, busy: boolean): boolean {
  const { view, backdrop, layers, groundCut, flat, landmarkModels } = frame;
  return !busy && !!backdrop && !backdrop.venue && !backdrop.ghosts && layers.every(isStanding) && !flat && !groundCut?.cavity.length
    && view.w / Math.max(view.scale, .01) > WIDE && (!view.perspective || (view.perspective.eye[1] ?? 0) * view.w / view.perspective.focal > WIDE)
    && !landmarkModels?.some((model) => model.groundCavity?.length) && backdrop.tiles.every((draw) => (draw.fade ?? 1) === 1 && !draw.sections?.length);
}

export interface Shown { readonly things: unknown[]; readonly light: number[] }

/** Bodies change their rows in each frame, wherever they stand in the list. */
const isBody = (object: Object3D): boolean => (object as Mesh).geometry?.userData["cabin"] !== undefined;
const isLight = (object: Object3D): boolean => (object as Light).isLight;

/** The still city and what moves over it. A light shines on both: each is drawn by itself. */
export function parted(list: readonly Object3D[], count: number): { still: Object3D[]; moving: Object3D[] } {
  const still: Object3D[] = [], moving: Object3D[] = [];
  list.forEach((object, i) => {
    const light = isLight(object), stands = i < count && !isBody(object);
    if (light || stands) still.push(object);
    if (light || !stands) moving.push(object);
  });
  return { still, moving };
}

/** Everything a still picture is drawn with. `exact` is what its caller knows beyond the objects: the applied projection,
 *  with its near and far, and what stands in the shadow map. Shapes, places, textures and their versions are compared exactly, the numbers of
 *  the materials and lights as light. */
export function shownBy(exact: readonly unknown[], still: readonly Object3D[]): Shown {
  const things: unknown[] = [...exact], light: number[] = [], seen = new Set<unknown>();
  const number = (value: unknown, drifts = false): void => {
    if (typeof value === "number") light.push(value);
    else if (typeof value === "boolean" || typeof value === "string") things.push(value);
    else if (Array.isArray(value)) for (const one of value) number(one);
    else if (ArrayBuffer.isView(value)) light.push(...(value as Float32Array));
    else if (value && typeof value === "object") {
      if ("elements" in value) things.push(...(value.elements as number[]));
      else if ("isTexture" in value) things.push(value, drifts ? 0 : (value as Texture).version);
      else if ("toArray" in value) light.push(...(value as Color).toArray());
      else things.push(value);
    } else things.push(value);
  };
  const surface = (material: Material): void => {
    if (seen.has(material)) return;
    seen.add(material);
    things.push(material.id, material.version, material.visible);
    light.push(material.opacity);
    const { uniforms, color, emissive, emissiveIntensity, map } = material as Material & Partial<RawShaderMaterial & MeshStandardMaterial>;
    for (const value of [color, emissive, emissiveIntensity, map]) if (value !== undefined) number(value);
    for (const [name, uniform] of Object.entries(uniforms ?? {})) if (!CLOCKS.has(name) && !seen.has(uniform)) { seen.add(uniform); number(uniform.value, name === SKY); }
  };
  for (const root of still) root.traverseVisible((object) => {
    things.push(object.id, ...object.matrixWorld.elements);
    if (isLight(object)) { const { color, intensity } = object as Light; light.push(...color.toArray(), intensity); return; }
    const { geometry, material } = object as Mesh;
    if (!geometry) return;
    things.push(geometry.id, geometry.drawRange.start, geometry.drawRange.count, (geometry as InstancedBufferGeometry).instanceCount, geometry.index?.version);
    for (const attribute of Object.values(geometry.attributes)) things.push("data" in attribute ? attribute.data.version : attribute.version);
    for (const one of [material].flat()) surface(one);
  });
  return { things, light };
}

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.length === b.length && a.every((value, i) => value === b[i]);
/** Whether a picture drawn as `before` may stand for `now`. */
export const stands = (before: Shown, now: Shown): boolean => same(before.things, now.things)
  && before.light.length === now.light.length && before.light.every((value, i) => Math.abs(value - now.light[i]!) <= JUMP * Math.max(1, Math.abs(value)));

export class StillLayer {
  private readonly renderer: WebGLRenderer;
  private readonly material = new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader, fragmentShader, depthTest: true, depthWrite: true, depthFunc: AlwaysDepth, blending: NoBlending,
    uniforms: { tColour: { value: null }, tDepth: { value: null } },
  });
  private readonly geometry = new BufferGeometry();
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private kept: WebGLRenderTarget | null = null;
  private shown: Shown | null = null;
  private last: Shown | null = null;
  private keptAt = -Infinity; private flashed = -Infinity;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private readonly lost = (): void => this.release();

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    renderer.domElement.addEventListener("webglcontextlost", this.lost);
  }

  /** Whether the blue light of a patrol falls on roads, walls and trees, or did a moment ago: it moves and pulses with
   *  the frame, so no still city is kept meanwhile. Asked once in each frame. */
  flashes({ glow, beacons }: Pick<SceneLighting, "glow" | "beacons">, at = performance.now()): boolean {
    if (glow > 0 && beacons?.[3]) this.flashed = at; // What the shaders ask first (light-chunks.ts).
    return at - this.flashed < DARK_MS;
  }

  /** Paints a frame into the bound target: the first `count` objects of `list` are the still city. `exact` is null when
   *  this frame cannot keep one, else what it was drawn with beyond the camera and the objects (see `shownBy`). */
  paint(list: Object3D[], count: number, camera: AxisCamera, exact: readonly unknown[] | null, paint: (objects: Object3D[]) => void, at = performance.now()): void {
    const target = this.renderer.getRenderTarget(), before = this.last;
    const fits = !!exact && target instanceof WebGLRenderTarget && !!target.depthTexture && mayKeep(target.width * target.height);
    Object.assign(stillCity, { keeps: fits, stood: false });
    if (!fits) { this.shown = this.last = null; paint(list); return; }
    const { still, moving } = parted(list, count), now = shownBy([target.width, target.height, ...camera.projectionMatrix.elements, ...camera.eyeDepth.value, ...exact], still);
    // A picture of another place or light is forgotten at once. Its memory stays for the next one until FREE_MS without
    // use: a running city changes something about once a second.
    if (!before || !stands(before, now)) { this.shown = null; this.last = now; paint(list); return; }
    this.last = now;
    if (this.kept && this.shown && at - this.keptAt < REFRESH_MS && stands(this.shown, now)) {
      this.copy(this.kept, target);
      stillCity.stood = true;
    } else {
      paint(still);
      this.copy(target, this.fitting(target));
      this.renderer.setRenderTarget(target);
      this.shown = now; this.keptAt = at;
    }
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.release(), FREE_MS);
    paint(moving);
  }

  private copy(from: WebGLRenderTarget, to: WebGLRenderTarget): void {
    this.material.uniforms["tColour"]!.value = from.texture;
    this.material.uniforms["tDepth"]!.value = from.depthTexture;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  private fitting({ width, height, texture }: WebGLRenderTarget): WebGLRenderTarget {
    if (this.kept?.width === width && this.kept.height === height && this.kept.texture.type === texture.type) return this.kept;
    this.free();
    const depth = new DepthTexture(width, height, UnsignedInt248Type);
    depth.format = DepthStencilFormat;
    depth.minFilter = depth.magFilter = NearestFilter;
    return this.kept = new WebGLRenderTarget(width, height, { type: texture.type, depthBuffer: true, stencilBuffer: true, depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter });
  }

  private free(): void {
    this.kept?.depthTexture?.dispose();
    this.kept?.dispose();
    this.kept = null;
  }

  private release(): void {
    clearTimeout(this.idle);
    this.free();
    this.shown = this.last = null;
  }

  dispose(): void {
    this.release();
    this.renderer.domElement.removeEventListener("webglcontextlost", this.lost);
    this.geometry.dispose();
    this.material.dispose();
  }
}
