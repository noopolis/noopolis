// One moving, lit head: its pose, the depth from its main lamp, the light laid out on its skin with soft copies, and the
// objects that draw it from those pictures (stage.ts). Places are metres in the frame of the chest.
import {
  BufferAttribute, BufferGeometry, Camera, CustomBlending, DepthTexture, DoubleSide, Euler, FloatType, GLSL3, HalfFloatType, InstancedBufferGeometry, LinearFilter,
  Matrix3, Matrix4, Mesh, NearestFilter, OneFactor, RawShaderMaterial, RedFormat, RGBAFormat, Scene, UnsignedByteType, UnsignedShortType, Vector2, Vector3, Vector4,
  WebGLRenderTarget, ZeroFactor, type IUniform, type RenderTargetOptions, type WebGLRenderer,
} from "three";
import { eyeFrag, eyeVert } from "./eye-glsl.ts";
import type { Triple } from "./file.ts";
import type { HeadLight } from "./light.ts";
import type { HeadModel } from "./model.ts";
import { mouthFrag, mouthVert } from "./mouth-glsl.ts";
import { blurFrag, depthFrag, depthVert, LAMPS, lightFrag, lightVert, poseFrag, quad, RAYS } from "./pass-glsl.ts";
import { skinFrag, skinVert } from "./skin-glsl.ts";
import { strandFrag, strandVert } from "./strand-glsl.ts";

const u = <T>(value: T): IUniform<T> => ({ value });
const vec = (v: readonly number[]): Vector3 => new Vector3(v[0], v[1], v[2]);
const soft = (size: number, o: RenderTargetOptions = {}): WebGLRenderTarget => new WebGLRenderTarget(size, size,
  { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, ...o });
const shader = (vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>, extra: object = {}): RawShaderMaterial =>
  new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, ...extra });
// Everything drawn takes its dot whole and clears the alpha there: what is left of it is how much of the dot is free.
const whole = { side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: ZeroFactor };
const lone = (geometry: BufferGeometry, material: RawShaderMaterial): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
  return mesh;
};
const HAIRS = [["scalp", 6, 36e-6, 1], ["beard", 3, 34e-6, .45], ["brows", 4, 22e-6, .4], ["lashes", 6, 36e-6, 1]] as const;
/** Soft room light reaches between the hairs. */
const HAIR_OPEN = .9, HAIR_FILL = .55;
/** Widths of the soft copies, mm. */
const SOFT = [.35, .9, 1.9, 4.2];

export type Weights = Record<string, number>;
/** `rims`: half the distance of the two rims of the glasses, their height, depth and radius; no radius, no glasses. */
export interface HeadPose { rims?: Vector4 | undefined; weights: Weights; /** Degrees to the left, up, and inward for each eye. */ gaze: readonly [side: number, up: number, close: number]; turn: Matrix4; shift: Vector3 }

export class Head {
  readonly model: HeadModel;
  readonly scene = new Scene();
  readonly rigid = new Matrix4();
  private readonly renderer: WebGLRenderer;
  private readonly camera = new Camera();
  private readonly shared; private readonly pose; private readonly depth; private readonly shell; private readonly light; private readonly blur; private readonly skin; private readonly eyes;
  private readonly posed: WebGLRenderTarget; private readonly depths: WebGLRenderTarget; private readonly copies: WebGLRenderTarget[]; private readonly helpers: WebGLRenderTarget[];
  private readonly stretch = soft(256);
  private readonly steps: Record<"pose" | "blur" | "depth" | "light", Scene>;
  private readonly strands: { mesh: Mesh; geometry: InstancedBufferGeometry; material: RawShaderMaterial; radius: number; count: number; kind: string }[] = [];
  private readonly teeth: Mesh; private readonly tongue: Mesh;
  private readonly tile: number;
  private step = 0; private warm = false; private measured = false;

  constructor(renderer: WebGLRenderer, model: HeadModel, near: boolean) {
    this.renderer = renderer; this.model = model;
    const { list, pictures: p } = model, { look } = list, size = near ? 512 : 256, tile = this.tile = near ? 256 : 128;
    this.posed = new WebGLRenderTarget(list.tw, list.th, { count: 2, type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
    this.depths = new WebGLRenderTarget(tile * 4, tile, { format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter });
    const seen = this.depths.depthTexture = new DepthTexture(tile * 4, tile, UnsignedShortType);
    seen.minFilter = seen.magFilter = NearestFilter;
    this.copies = [size, size / 2, size / 4, size / 4].map((s) => soft(s)); this.helpers = [size, size / 2, size / 4].map((s) => soft(s));
    const S = this.shared = {
      uPos: u(this.posed.textures[0]), uNor: u(this.posed.textures[1]), uRims: u(new Vector4()), uTurn: u(new Matrix3()), uRigid: u(this.rigid), uViewProj: u(new Matrix4()), uEye: u(new Vector3()),
      uLamp: u(Array.from({ length: LAMPS }, () => ({ at: new Vector3(0, 0, 9), halfW: new Vector3(1, 0, 0), halfH: new Vector3(0, 1, 0), col: new Vector3() }))), uLamps: u(1),
      uSky: u(new Vector3()), uGround: u(new Vector3()), uUp: u(new Vector3(0, 1, 0)), uLtc1: u(model.shine[0]), uLtc2: u(model.shine[1]), uOcc: u(p["occ"]!),
      uJaw: u(0), uLids: u(new Vector2()), uDepth: u(seen), uRayView: u(Array.from({ length: RAYS }, () => new Matrix4())), uRayDir: u(Array.from({ length: RAYS }, () => new Vector3())), uRays: u(RAYS), uTile: u(tile),
    };
    const flat = { depthTest: false, depthWrite: false }, shade = { side: DoubleSide, colorWrite: false }, uLampView = u(new Matrix4());
    this.pose = shader(quad, poseFrag(list.shapes.length), { uBase: u(model.base), uShapes: u(model.shapes), uW: u(list.shapes.map(() => 0)), uTurn: S.uTurn, uPivot: u(vec(list.pivot)), uShift: u(new Vector3()) }, flat);
    this.depth = shader(depthVert, depthFrag, { ...S, uLampView }, shade); this.shell = shader(depthVert, depthFrag, { ...S, uLampView }, { ...shade, defines: { SHELL: "" } });
    this.light = shader(lightVert, lightFrag, { ...S, uShine: u(p["shine"]!), uSpan: u(.35), uThrough: u(1) }, { ...flat, side: DoubleSide });
    this.blur = shader(quad, blurFrag, { uSrc: u(null), uStretch: u(this.stretch.texture), uDir: u(new Vector2()), uMm: u(1) }, flat);
    const defines = { defines: { CHEAP: "" } };
    this.skin = shader(skinVert, skinFrag, { ...S, uColour: u(p["colour"]!), uRelief: u(p["relief"]!), uShine: u(p["shine"]!), uL0: u(this.copies[0]!.texture), uL1: u(this.copies[1]!.texture), uL2: u(this.copies[2]!.texture), uL3: u(this.copies[3]!.texture),
      uTintCol: u(vec(look.tint ?? [.036, .021, .012])), uReliefAmt: u(1), uSoft: u(1), uShineAmt: u(1), uReliefSize: u(2048), uReliefMax: u(look.reliefMax ?? .03), uFolds: u(p["folds"]!), uFoldBox: u(new Vector4(...list.foldBox.box)), uFoldMax: u(list.foldBox.max), uFold: u(0), uBase: u(model.base), uNeckEnd: u(look.neckEnd ?? -.2205),
      uLidSkin: u(p["lidskin"]!), uLidBox: u(new Vector4(...list.lidBox.box)), uShut: u(new Vector2()) }, { ...whole, ...defines });
    this.eyes = shader(eyeVert, eyeFrag, { ...S, uLids: u(new Vector2()), uEyeAt: u([new Vector3(), new Vector3()]), uEyeM: u([new Matrix3(), new Matrix3()]), uLook: u([new Matrix3(), new Matrix3()]), uBall: u(new Vector4(...list.ball)), uLidMap: u(model.lids), uEyeMap: u(p["iris"]!),
      uWhite: u(vec(look.eyeWhite ?? [.94, 1.02, 1.1])), uGain: u(vec(look.eyeGain ?? [.49, .56, 1.2])), uGlintAt: u(new Vector3()), uGlintX: u(new Vector3()), uGlintY: u(new Vector3()), uGlintCol: u(new Vector3()) }, whole);
    const mouth = (front: Triple, back: Triple, z: [number, number], from: number, uRough: number, uF0: number): RawShaderMaterial => shader(mouthVert, mouthFrag, { ...S, uFront: u(vec(front)), uBack: u(vec(back)), uDepthZ: u(new Vector2(...z)), uRough: u(uRough), uF0: u(uF0), uDim: u(1),
      uLipId: u(new Vector2(...list.lip)), uTongueFrom: u(from), uTeethZ: u(list.teethShift) }, whole);
    const deep = model.tongue.getAttribute("position").array, zs = Array.from({ length: deep.length / 3 }, (_, i) => deep[i * 3 + 2]!);
    this.scene.add(lone(model.skin, this.skin), lone(model.ball, this.eyes));
    this.scene.add(this.teeth = lone(model.teeth, mouth([.66, .59, .49], [.047, .022, .022], [.068 + list.teethShift, .0795 + list.teethShift], list.teethFrom, .22, .04)));
    this.scene.add(this.tongue = lone(model.tongue, mouth([.18, .04, .047], [.05, .014, .0135], [zs.reduce((a, b) => Math.min(a, b)), zs.reduce((a, b) => Math.max(a, b))], list.tongueFrom, .4, .03)));
    for (const [kind, parts, radius, share] of HAIRS) {
      const [first, count] = list.hair[kind], geometry = new InstancedBufferGeometry(), index: number[] = [];
      if (!count) continue;
      for (let i = 0; i < parts; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      geometry.setIndex(index); geometry.setAttribute("position", new BufferAttribute(new Float32Array((parts + 1) * 6), 3));
      const material = shader(strandVert(parts), strandFrag, { ...S, uHair: u(model.hair), uBase: u(model.base), uDot: u(1e-4), uWide: u(1), uFirst: u(first), uTone: u(vec(look.hairTone ?? [1, 1, 1])), uShines: u(vec(look.hairShines ?? [4, 2.5, 1.5])), uOpen: u(HAIR_OPEN * (look.hairOpen ?? 2.2)),
        uSide: u(vec(look.hairSide ?? [.22, .62, 1.32])), uKeyFill: u(new Vector2(...(look.hairKeyFill ?? [.75, 9])).multiply(new Vector2(1, HAIR_FILL))), uThick: u(1), uMin: u(.27), uFade: u(1), uFaceTone: u(vec(look.faceTone ?? [1.97, 1.82, 1.67])), uTail: u(list.box[0][1] < -.26 ? 1 : 0) }, { ...whole, alphaToCoverage: true });
      const mesh = lone(geometry, material);
      this.scene.add(mesh);
      // The middle file already contains only the visible share of the beard.
      const visible = kind === "brows" ? look.brows ?? share : kind === "beard" && !near ? 1 : share;
      this.strands.push({ mesh, geometry, material, radius: radius * (list.wide[kind] ?? 1), count: count * visible, kind });
    }
    const alone = (...meshes: Mesh[]): Scene => { const scene = new Scene(); scene.matrixWorldAutoUpdate = false; return scene.add(...meshes); }, corner = new BufferGeometry();
    corner.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    this.scene.matrixWorldAutoUpdate = false;
    this.steps = { pose: alone(lone(corner, this.pose)), blur: alone(lone(corner, this.blur)), depth: alone(lone(model.coarse, this.depth), lone(model.shell, this.shell)), light: alone(lone(model.skin, this.light)) };
  }

  /** Builds the programs beside the page's own work. */
  async build(): Promise<void> {
    const r = this.renderer, held = r.getRenderTarget(), wait: Promise<unknown>[] = [];
    r.setRenderTarget(this.copies[0]!);
    for (const scene of [this.scene, ...Object.values(this.steps)]) wait.push(r.compileAsync(scene, this.camera));
    r.setRenderTarget(held);
    await Promise.all(wait);
  }

  setLight(light: HeadLight, mix = 1): void {
    const S = this.shared, up = new Vector3(0, 1, 0), toward = (v: Vector3, to: readonly number[]) => v.lerp(vec(to), mix), mid = new Vector3(0, -.03, .04);
    toward(S.uSky.value, light.sky); toward(S.uGround.value, light.ground); S.uUp.value.set(...light.up); S.uLamps.value = light.lamps.length;
    light.lamps.forEach((lamp, i) => {
      const t = S.uLamp.value[i]!, to = vec(lamp.at).lerp(t.at, 1 - mix), dist = to.length(), d = to.clone().divideScalar(dist), half = lamp.size / 2;
      const x = new Vector3().crossVectors(up, d).normalize(), y = new Vector3().crossVectors(d, x), form = 4 * half * half / Math.PI / (dist * dist + half * half);
      t.at.copy(to); t.halfW.copy(x).multiplyScalar(half); t.halfH.copy(y).multiplyScalar(half);
      t.col.lerp(vec(lamp.light).divideScalar(form), mix);
      if (i) return;
      // The eyes mirror the lamp itself: small and far brighter than what it lights.
      const E = this.eyes.uniforms, wide = Math.min(.45, Math.max(.12, half / dist)), bright = Math.min(26, 1 / Math.max(form, .02));
      E["uGlintAt"]!.value.copy(d); E["uGlintX"]!.value.copy(x).multiplyScalar(wide); E["uGlintY"]!.value.copy(y).multiplyScalar(wide * 1.2); E["uGlintCol"]!.value.set(...lamp.light).multiplyScalar(bright);
      const R = .175, at = (k: Vector3, a: number, h: Vector3, b: number, v: Vector3) => k.clone().addScaledVector(h, a * .92).addScaledVector(v, b * .92);
      for (let n = 0; n < RAYS; n++) {
        const ray = at(t.at, (n + .5) / RAYS * 2 - 1, t.halfW, ((n * .61803 + .31) % 1) * 2 - 1, t.halfH).sub(mid).normalize(), rx = new Vector3().crossVectors(up, ray).normalize(), ry = new Vector3().crossVectors(ray, rx);
        S.uRayDir.value[n]!.copy(ray);
        S.uRayView.value[n]!.set(rx.x / R, rx.y / R, rx.z / R, -rx.dot(mid) / R, ry.x / R, ry.y / R, ry.z / R, -ry.dot(mid) / R, -ray.x / R, -ray.y / R, -ray.z / R, ray.dot(mid) / R, 0, 0, 0, 1);
      }
    });
  }

  setPose({ weights, gaze, turn, shift, rims }: HeadPose): void {
    const { list } = this.model, S = this.shared, pivot = vec(list.pivot), rest = (name: string): number => name.startsWith("eyeBlink") ? list.lidRest : name === "lidSquint" ? list.squintRest : 0;
    const w = Object.fromEntries(list.shapes.map((name) => [name, rest(name) + (1 - rest(name)) * (weights[name] ?? 0)]));
    this.pose.uniforms["uW"]!.value = list.shapes.map((name) => w[name]!); this.pose.uniforms["uShift"]!.value.copy(shift);
    S.uTurn.value.setFromMatrix4(turn);
    if (rims) S.uRims.value.copy(rims); else S.uRims.value.set(0, 0, 0, 0);
    this.rigid.makeTranslation(pivot.clone().add(shift)).multiply(turn).multiply(new Matrix4().makeTranslation(pivot.clone().negate()));
    const left = w["eyeBlinkLeft"] ?? 0, right = w["eyeBlinkRight"] ?? 0, jaw = S.uJaw.value = w["jawOpen"] ?? 0, E = this.eyes.uniforms;
    this.skin.uniforms["uShut"]!.value.set(...(list.lidBox.right > 0 ? [left, right] : [right, left])); this.skin.uniforms["uFold"]!.value = Math.min(1, 1.15 * (w["cheekLift"] ?? 0));
    S.uLids.value.set(left, right); E["uLids"]!.value.set(right, left);
    for (const i of [0, 1] as const) {
      const eye = new Matrix4().makeRotationFromEuler(new Euler(-(gaze[1] + list.rest[i][1]) * Math.PI / 180, (gaze[0] - Math.sign(list.balls[i][0]) * gaze[2] + list.rest[i][0]) * Math.PI / 180, 0, "YXZ"));
      E["uLook"]!.value[i].setFromMatrix4(eye); E["uEyeM"]!.value[i].setFromMatrix4(new Matrix4().multiplyMatrices(turn, eye)); E["uEyeAt"]!.value[i].set(...list.balls[i]).applyMatrix4(this.rigid);
    }
    this.tongue.visible = jaw > .04; this.teeth.visible = jaw + (w["upperLipUp"] ?? 0) + (w["lowerLipDown"] ?? 0) > .04;
  }

  private pass(scene: Scene, target: WebGLRenderTarget, clear = false): void {
    this.renderer.setRenderTarget(target);
    if (clear) this.renderer.clear();
    this.renderer.render(scene, this.camera);
  }

  /** The next picture is the first after a pause: do all of the work at once, nothing is left of the old light. */
  wake(): void { this.warm = false; }

  /** Everything before the picture. Depth, light and soft copies take turns, a third of the work in each frame. */
  prepare(): void {
    const r = this.renderer, T = this.tile, d = this.depths, turn = this.warm ? this.step++ % 3 : -1, B = this.blur.uniforms;
    if (!this.measured) this.measure();
    this.measured = this.warm = true;
    this.pass(this.steps.pose, this.posed);
    if (turn < 1) {
      r.setRenderTarget(d); r.clear(); d.scissorTest = true;
      for (let i = 0; i < RAYS; i++) { d.viewport.set(i * T, 0, T, T); d.scissor.copy(d.viewport); this.depth.uniforms["uLampView"]!.value.copy(this.shared.uRayView.value[i]!); this.pass(this.steps.depth, d); }
      d.scissorTest = false;
    }
    if (turn < 0 || turn === 1) this.pass(this.steps.light, this.copies[0]!, true);
    for (let i = turn < 0 || turn === 1 ? 0 : 1; i < (turn < 0 || turn === 2 ? 4 : turn === 1 ? 1 : 0); i++) {
      const to = this.copies[i]!, helper = this.helpers.find((h) => h.width === to.width)!;
      B["uMm"]!.value = SOFT[i]!; B["uSrc"]!.value = this.copies[Math.max(0, i - 1)]!.texture; B["uDir"]!.value.set(1, 0); this.pass(this.steps.blur, helper);
      B["uSrc"]!.value = helper.texture; B["uDir"]!.value.set(0, 1); this.pass(this.steps.blur, to);
    }
  }

  // How large one dot of the laid-out skin is on the face, once.
  private measure(): void {
    const m = shader("precision highp float; in vec2 uv; in vec2 st; out vec2 s; void main() { s = st; gl_Position = vec4(uv * 2.0 - 1.0, 0, 1); }",
      "precision highp float; in vec2 s; out vec4 o; void main() { o = vec4(s / 1000.0, 0, 1); }", {}, { side: DoubleSide, depthTest: false });
    const scene = new Scene().add(lone(this.model.skin, m));
    this.pass(scene, this.stretch, true); m.dispose();
  }

  /** `dot`: the size of one dot of the picture at one metre. Far away fewer and wider hairs are drawn. */
  view(viewProj: Matrix4, eye: Vector3, dot: number): void {
    this.shared.uViewProj.value.copy(viewProj); this.shared.uEye.value.copy(eye);
    const least = .27 * dot * eye.length();
    for (const { geometry, material, radius, count, kind } of this.strands) {
      const share = Math.min(1, Math.max(radius / least, .03)), most = kind === "scalp" ? 9 : 1.8, fade = kind === "beard" || kind === "brows" ? Math.min(1, Math.max(0, (share - .12) / .35)) : 1;
      geometry.instanceCount = Math.round(count * share * fade);
      material.uniforms["uWide"]!.value = Math.min(1 / share, most * Math.max(1, least / radius)); material.uniforms["uDot"]!.value = dot;
    }
  }

  dispose(): void {
    for (const scene of [this.scene, ...Object.values(this.steps)]) scene.traverse((o) => { if (o instanceof Mesh) (o.material as RawShaderMaterial).dispose(); });
    for (const { geometry } of this.strands) geometry.dispose();
    for (const target of [this.posed, this.depths, this.stretch, ...this.copies, ...this.helpers]) target.dispose();
    this.depths.depthTexture?.dispose(); this.model.dispose();
  }
}
