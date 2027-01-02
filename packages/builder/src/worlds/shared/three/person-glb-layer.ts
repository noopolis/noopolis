// People who wear an authored character (noopolis.person-glb.v1, person-glb.ts) in place of their person look. A body
// part that names a character (PersonCharacterDraw) is taken from the instanced bodies once that character is in, and
// drawn as the character instead: one clone per person, posed every frame from the look's own bone matrices
// (person-rig-targets.ts, person-glb-rig.ts), so it stands, walks, sits, sleeps and applauds where the look would.
// Until a character has loaded and its programs have linked, and wherever it never loads (no WebGL, the offline
// file), the look draws as before. The face blinks with the look's blink clock, breathes and opens its jaw to speak
// through the contract's ARKit shapes. Each frame lights the characters by a sky and a sun set from the scene's, or, in
// the looks drawn offscreen first, outdoors by the city's own light (person-glb-light.ts).
import {
  CircleGeometry, Color, DirectionalLight, GLSL3, Group, HemisphereLight, Mesh, RawShaderMaterial, Scene, SkinnedMesh,
  type Material, type Object3D, type Texture,
} from "three";
import { cinematicLighting } from "../../core/index.ts";
import { noteDrawnMouth, rigTargets, type PersonCharacterDraw } from "../layout/index.ts";
import { customLookKey } from "@noopolis/model";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";
import { applyCustomLook } from "./person-custom.ts";
import { fitClothes, type FittedClothes } from "./person-glb-fitted.ts";
import { parsePersonGlb, type PersonCharacter } from "./person-glb.ts";
import { cityLit, lightCharacter, type CityUniforms } from "./person-glb-light.ts";
import { personRig, poseRig, type PersonRig } from "./person-glb-rig.ts";
import { mouthOf, noteHands, noteMouth, type Mouth } from "./person-glb-mouth.ts";
import { showLegs } from "./person-glb-tuck.ts";
import type { BodyInstance, SceneLighting } from "./scene-frame.ts";

interface Loaded { character: PersonCharacter; clothes: FittedClothes; clone: (scene: Object3D) => Object3D }
interface Worn { character: string; key: string; holder: Group; rig: PersonRig; mouth: Mouth | undefined; morphs: Morphs; outdoors: boolean; used: number; owned: Material[] }
interface Draw { item: BodyInstance; draw: PersonCharacterDraw }
type Morphs = { mesh: Mesh; shapes: Partial<Record<Shape, number>> }[];
const shapes = ["eyeBlinkLeft", "eyeBlinkRight", "jawOpen", "mouthClose", "noseSneerLeft", "noseSneerRight"] as const;
type Shape = typeof shapes[number];
// Frames a person may go unseen before its clone is let go, and milliseconds before idle characters release on quiet views.
const idleFrames = 240, IDLE_MS = 12_000;

/** Fetches a character's bytes by id (#person-characters; undefined where the page carries none, quietly), and links
 * its programs, lit as `lights` light it, before its first draw (WebGLRenderer.compileAsync). */
export interface CharacterSource {
  load(id: string): Promise<Uint8Array | undefined>;
  prepare(scene: Object3D, lights: Scene): Promise<unknown>;
}

const contactVertex = `precision highp float;
in vec3 position;
in vec2 uv;
uniform mat4 projectionMatrix; ${eyeDepthUniform}
uniform mat4 modelViewMatrix;
out vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); ${eyeDepth} }`;

const contactFragment = `precision highp float;
in vec2 vUv;
uniform float uAlpha;
out vec4 fragColor;
void main(){
  float r=length(vUv*2.-1.);
  float a=smoothstep(1.,0.12,r);
  fragColor=vec4(0.06,0.08,0.13,a*a*uAlpha);
}`;

export class PersonLayer {
  private readonly loaded = new Map<string, Loaded | null>();
  private readonly worn = new Map<string, Worn>();
  private readonly draws = new Map<string, Draw>();
  private readonly posed: Group[] = [];
  private readonly contacts: Mesh[] = [];
  private readonly contactGeo = new CircleGeometry(0.36, 16);
  private readonly contactMat = new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader: contactVertex, fragmentShader: contactFragment,
    uniforms: { uAlpha: { value: 0.34 } }, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  private readonly sky = new HemisphereLight();
  private readonly sun = new DirectionalLight();
  private frame = 0;
  private shown = 0;
  private prepared = false;
  private enteringHome = false;
  private disposed = false;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly source: CharacterSource;
  // What the materials compile with in the look drawn now: the city's light, or three.js's own when unset.
  private lit: Material["onBeforeCompile"] | undefined;
  private readonly cityLit: Material["onBeforeCompile"] | undefined;

  /** `city`: the uniforms the scene's surfaces are lit by; without them the layer's own lights do everywhere. */
  constructor(source: CharacterSource, city?: CityUniforms) {
    this.source = source;
    this.cityLit = city && cityLit(city);
    this.contactMat.uniforms["eyeDepth"] = city?.["eyeDepth"] ?? { value: [1, 0, 0] };
    this.contactGeo.rotateX(-Math.PI / 2);
  }

  /** Starts a frame. `offscreen`: its look lays the scene on the canvas from a target of its own. */
  begin(offscreen = false, enteringHome = false): void {
    this.enteringHome = enteringHome;
    const lit = offscreen ? this.cityLit : undefined;
    if (lit !== this.lit) {
      this.lit = lit;
      for (const loaded of this.loaded.values()) if (loaded) lightCharacter(loaded.character.scene, lit);
      for (const worn of this.worn.values()) lightCharacter(worn.holder, lit);
    }
    this.frame++;
    this.draws.clear();
    this.posed.length = 0;
    this.prepared = false;
  }

  /** Whether a body part is drawn as its character this frame (so the instanced bodies leave it out). */
  take(item: BodyInstance): boolean {
    const draw = item.character;
    if (!draw) return false;
    const ready = this.ready(draw.character);
    if (ready && !this.draws.has(draw.id)) this.draws.set(draw.id, { item, draw });
    return ready;
  }

  /** The parts the instanced bodies still draw: all but those taken by a character. */
  others(items: readonly BodyInstance[]): readonly BodyInstance[] {
    let kept: BodyInstance[] | undefined;
    items.forEach((item, i) => {
      if (this.take(item)) kept ??= items.slice(0, i);
      else kept?.push(item);
    });
    return kept ?? items;
  }

  // The dressed instanced bodies already cover the wait. Keep a character that is ready, but do not
  // fit a second body just as the close one arrives. Outside the room it can be requested again.
  private skip(id: string): boolean {
    return this.enteringHome && (id === "almagro/mara" || id === "almagro/julian");
  }

  /** Whether a character is in and linked; asks for it the first time. */
  ready(id: string): boolean {
    if (this.loaded.has(id)) return !!this.loaded.get(id);
    if (this.skip(id)) return false;
    this.loaded.set(id, null);
    void this.fetch(id);
    return false;
  }

  /** Poses this frame's characters ahead of the shadow pass so they can cast directional shadows. */
  prepare(): readonly Group[] {
    if (this.prepared) return this.posed;
    this.prepared = true;
    this.posed.length = 0;
    for (const [id, { item, draw }] of this.draws) {
      const worn = this.wear(id, draw);
      if (!worn) continue;
      worn.used = this.frame;
      // As the look's own light decides (scene-vertex.ts): 1 a window's lamp, 4 a room.
      const outdoors = !((item.roomLight ?? 0) & 5);
      if (worn.outdoors !== outdoors) {
        worn.outdoors = outdoors;
        worn.holder.traverse((node) => { node.receiveShadow = outdoors; });
      }
      const size = item.scale, scale = size * draw.legs / worn.rig.legLength;
      worn.holder.position.set(item.at[0] ?? 0, item.at[1] ?? 0, item.at[2] ?? 0);
      worn.holder.rotation.set(0, Math.atan2(item.turn[0] ?? 1, item.turn[1] ?? 0), 0);
      worn.holder.scale.setScalar(scale);
      const targets = draw.targets ?? rigTargets(draw.rest, draw.pose, draw.surfaces), standing = draw.standing;
      if (draw.grip) targets.grip = draw.grip;
      if (draw.held) targets.held = draw.held;
      if (standing && targets.settled !== undefined && targets.settled < 1) targets.from = { targets: rigTargets(standing.rest, standing.pose), ratio: standing.ratio };
      poseRig(worn.rig, targets, size / scale);
      showLegs(worn.rig, draw.legsShown);
      face(worn.morphs, draw);
      worn.holder.updateMatrixWorld(true);
      noteMouth(id, worn.mouth, worn.holder, draw.rest, draw.pose, scale / size);
      noteHands(id, ["L", "R"].map((side, i) => draw.held?.[i] ? worn.rig.bones.get("wrist." + side) : undefined), worn.holder, draw.rest, draw.pose, scale / size);
      this.posed.push(worn.holder);
    }
    return this.posed;
  }

  /** Poses this frame's characters and puts them, and the lights they need, among the frame's objects. */
  emit(target: Object3D[], lighting: SceneLighting, exposure = 1, room?: { mask(id: string, holder: Object3D): void }, dropIdle = false): void {
    this.prepare();
    this.shown = this.posed.length;
    if (room) for (const [id, worn] of this.worn) if (worn.used === this.frame) room.mask(id, worn.holder);
    const cinematic = cinematicLighting();
    const contactAlpha = cinematic ? Math.max(0, 0.36 * (1 - lighting.glow * 0.9)) : 0;
    this.contactMat.uniforms["uAlpha"]!.value = contactAlpha;
    let contactIdx = 0;
    for (const holder of this.posed) {
      if (contactAlpha > 0.01) {
        const disc = this.contacts[contactIdx++] ??= new Mesh(this.contactGeo, this.contactMat);
        disc.frustumCulled = false;
        disc.position.set(holder.position.x, holder.position.y + 0.014, holder.position.z);
        disc.updateMatrixWorld(true);
        target.push(disc);
      }
      target.push(holder);
    }
    if (this.draws.size) {
      clearTimeout(this.idleTimer); this.idleTimer = undefined;
      light(this.sky, this.sun, lighting, cinematic, exposure);
      target.push(this.sky, this.sun);
    } else if (this.worn.size || this.loaded.size) {
      if (dropIdle) {
        clearTimeout(this.idleTimer); this.idleTimer = undefined;
        this.releaseIdle();
      } else if (this.idleTimer === undefined) {
        this.idleTimer = setTimeout(() => {
          this.idleTimer = undefined;
          if (!this.disposed && !this.draws.size) this.releaseIdle();
        }, IDLE_MS);
      }
    }
    for (const [id, worn] of this.worn) if (this.frame - worn.used > idleFrames) this.forget(id, worn);
  }

  private releaseIdle(): void {
    for (const [id, worn] of this.worn) this.forget(id, worn);
    for (const [id, loaded] of this.loaded) if (loaded) { release(loaded.character.scene); loaded.clothes.dispose(); this.loaded.delete(id); }
  }

  /** How many people the last frame drew as their characters. */
  drawn(): number {
    return this.shown;
  }

  /** Lets go of every character and the GPU resources they hold. */
  dispose(): void {
    this.disposed = true;
    clearTimeout(this.idleTimer); this.idleTimer = undefined;
    for (const loaded of this.loaded.values()) if (loaded) { release(loaded.character.scene); loaded.clothes.dispose(); }
    this.loaded.clear();
    for (const [id, worn] of this.worn) this.forget(id, worn);
    this.draws.clear();
    this.posed.length = 0;
    this.contacts.length = 0;
    this.contactGeo.dispose();
    this.contactMat.dispose();
    this.sky.dispose();
    this.sun.dispose();
  }

  private async fetch(id: string): Promise<void> {
    try {
      const [bytes, { clone }] = await Promise.all([this.source.load(id), import("three/examples/jsm/utils/SkeletonUtils.js")]);
      if (!bytes || this.disposed) return;
      if (this.skip(id)) { this.loaded.delete(id); return; }
      const character = await parsePersonGlb(bytes);
      if (this.disposed || this.skip(id)) { release(character.scene); this.loaded.delete(id); return; }
      character.scene.traverse((node) => { if (node instanceof Mesh) node.frustumCulled = false; });
      // A character whose joints the rig cannot find keeps its people in their own look.
      personRig(character.scene);
      const clothes = await fitClothes(character, clone);
      lightCharacter(character.scene, this.lit);
      await this.source.prepare(character.scene, new Scene().add(new HemisphereLight(), new DirectionalLight()));
      if (this.disposed) { release(character.scene); clothes.dispose(); return; }
      this.loaded.set(id, { character, clothes, clone });
    } catch (error) {
      console.error("Character " + id + " did not load; its people keep their own look.", error);
    }
  }

  private forget(id: string, worn: Worn): void {
    for (const material of worn.owned) material.dispose();
    // A clone has skeletons of its own, each with its bones in a texture.
    worn.holder.traverse((node) => { if (node instanceof SkinnedMesh) node.skeleton.dispose(); });
    this.worn.delete(id);
    noteDrawnMouth(id, undefined);
  }

  // A person's clone, made again when its character or its custom look changes (a look is edited in place on a clone
  // at rest, so an edit takes a fresh clone).
  private wear(id: string, draw: PersonCharacterDraw): Worn | undefined {
    const { character } = draw, had = this.worn.get(id);
    const loaded = this.loaded.get(character), custom = loaded?.character.info.customization;
    const key = custom && draw.custom ? customLookKey(draw.custom) : "";
    if (had?.character === character && had.key === key) return had;
    if (!loaded) return undefined;
    if (had) this.forget(id, had);
    const scene = loaded.clone(loaded.character.scene), holder = new Group();
    const owned = custom && draw.custom ? applyCustomLook(scene, custom, draw.custom) : [];
    loaded.clothes.dress(scene);
    lightCharacter(scene, this.lit);
    holder.add(scene);
    const morphs: Morphs = [];
    scene.traverse((node) => {
      if (!(node instanceof Mesh) || !node.morphTargetDictionary) return;
      const found: Morphs[number]["shapes"] = {};
      for (const shape of shapes) if (node.morphTargetDictionary[shape] !== undefined) found[shape] = node.morphTargetDictionary[shape];
      morphs.push({ mesh: node, shapes: found });
    });
    const worn = { character, key, holder, rig: personRig(scene), mouth: mouthOf(scene), morphs, outdoors: false, used: this.frame, owned };
    this.worn.set(id, worn);
    return worn;
  }
}

// Blink with the look's blink clock, breathe about every four seconds (the nostrils flare and the lips part a little
// on the breath in) and open the jaw with speech.
function face(morphs: Morphs, draw: PersonCharacterDraw): void {
  const breath = .5 + .5 * Math.sin(draw.time * 1.5 + draw.id.length);
  const values: Record<Shape, number> = {
    eyeBlinkLeft: draw.blink ? 1 : 0, eyeBlinkRight: draw.blink ? 1 : 0,
    jawOpen: Math.min(1, .02 * breath + .55 * draw.talk), mouthClose: .02 * breath,
    noseSneerLeft: .06 * breath, noseSneerRight: .06 * breath,
  };
  for (const { mesh, shapes: found } of morphs) {
    const influences = mesh.morphTargetInfluences;
    if (!influences) continue;
    for (const shape of shapes) {
      const index = found[shape];
      if (index !== undefined) influences[index] = values[shape];
    }
  }
}

const daylight = new Color(), skyTint = new Color(), lamp = new Color();
// The sky light from the scene's ambient and daylight gain, kept as bright and warm as a lamp-lit room at night;
// the sun from its direction and colour.
function light(sky: HemisphereLight, sun: DirectionalLight, lighting: SceneLighting, cinematic = false, exposure = 1): void {
  const [r = 1, g = 1, b = 1] = lighting.gain, ambient = lighting.sun?.ambient ?? [.55, .58, .62];
  daylight.setRGB(r, g, b);
  skyTint.setRGB(ambient[0] ?? .55, ambient[1] ?? .58, ambient[2] ?? .62).multiply(daylight);
  const floor = cinematic ? (.36 + .34 * Math.min(1, lighting.glow)) : .7;
  const level = Math.max(skyTint.r, skyTint.g, skyTint.b);
  if (level < floor) skyTint.lerp(lamp.setRGB(1, .88, .74).multiplyScalar(floor), 1 - level / floor);
  sky.color.copy(skyTint);
  sky.groundColor.copy(skyTint).multiplyScalar(cinematic ? .32 : .45);
  sky.intensity = (cinematic ? 1.05 : 1.6) * exposure;
  const direction = lighting.sun?.direction, color = lighting.sun?.color ?? [0, 0, 0];
  sun.color.setRGB(color[0] ?? 0, color[1] ?? 0, color[2] ?? 0);
  const sunScale = exposure < 0.99 ? exposure * 0.22 : 1;
  sun.intensity = direction && direction[1]! > 0 ? (cinematic ? 1.85 : 1.4) * sunScale : 0;
  sun.position.set(direction?.[0] ?? 0, direction?.[1] ?? 1, direction?.[2] ?? 0);
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
}

function release(scene: Object3D): void {
  const materials = new Set<Material>(), textures = new Set<Texture>();
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value && typeof value === "object" && "isTexture" in value && value.isTexture) textures.add(value as Texture);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
}
