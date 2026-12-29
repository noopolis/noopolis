// Draws the parts of the Doral entrance: every part that stands more than once in one instanced draw a piece, and only where
// the camera looks. Their shadows are drawn apart, and only again when the sun or a caster has moved.
import {
  Color, DirectionalLight, Frustum, Group, InstancedMesh, Matrix4, Mesh, OrthographicCamera, Scene, Sphere, Texture, Vector3,
  type Camera, type Material, type MeshStandardMaterial, type Object3D, type WebGLRenderer,
} from "three";
import type { DoralLod, DoralPlacement } from "./doral-entrance-placements.ts";
import { paler, type DoralPart, type DoralPiece } from "./doral-part-pieces.ts";

/** One placement: `batch` is the part and level it shows now. */
export interface Stand { readonly spec: DoralPlacement; readonly at: Matrix4; shown: boolean; batch: string | null }
interface Drawn { readonly mesh: Mesh; readonly piece: DoralPiece }
interface Batch { readonly part: DoralPart; readonly drawn: readonly Drawn[]; readonly casts: readonly Drawn[]; shows: string; resident?: boolean }

const sphere = new Sphere(), place = new Matrix4(), tint = new Color(), middle = new Vector3();
/** The models a part casts its shadow from, best first: leaves throw the same shade from their lightest copy, the lions from the middle one. */
export const castLods = (part: string): readonly DoralLod[] => /palm|tropical-bed/.test(part) ? ["far", "mid"] : part === "lion-fountain" ? ["mid"] : [];
const SUN_STEP = 0.0008; // radians: 1.5 cm at the top of a palm, a third of a texel of the shadow map

export class DoralPartBatches {
  readonly group = new Group();
  private readonly stands: readonly Stand[];
  private readonly batches = new Map<string, Batch>();
  private readonly frustum = new Frustum();
  // The casters stand in a scene of their own, whose camera sees none of them: its picture is empty and its shadow map is the sun's.
  private readonly castScene = new Scene();
  private readonly castGroup = new Group();
  private readonly castSun = new DirectionalLight();
  private readonly nowhere = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly lit = new Vector3();
  private readonly litAt = new Vector3(Infinity);
  private stale = true;

  constructor(stands: readonly Stand[]) {
    this.stands = stands;
    this.castSun.castShadow = true;
    this.castScene.add(this.castGroup, this.castSun, this.castSun.target);
    this.nowhere.position.set(0, 1e6, 0); this.nowhere.rotation.x = Math.PI / 2;
  }

  /** The key of the model that draws the shadow of a stand. */
  private caster({ spec: { part }, batch }: Stand): string | null {
    return castLods(part).map((lod) => `${part}:${lod}`).find((key) => this.batches.has(key)) ?? batch;
  }

  has(key: string): boolean { return this.batches.has(key); }
  pieces(key: string): readonly DoralPiece[] | undefined { return this.batches.get(key)?.part.pieces; }

  /** Makes the draws of a loaded part, to be compiled first. `ready` lets stands take it. */
  add(key: string, id: string, part: DoralPart): { readonly home: Object3D; ready(): void } {
    const room = this.stands.filter((stand) => stand.spec.part === id).length, home = new Group(), shade = new Group();
    const make = (piece: DoralPiece, target: Group): Drawn => {
      const mesh = piece.many ?? (room > 1 ? new InstancedMesh(piece.geometry, piece.material, room) : new Mesh(piece.geometry, piece.material));
      if (mesh instanceof InstancedMesh && !piece.many) {
        mesh.count = 0;
        if (piece.paint && this.stands.some((stand) => stand.spec.part === id && stand.spec.paint !== undefined)) {
          mesh.material = paler(piece.material as MeshStandardMaterial, false);
          for (let i = 0; i < room; i++) mesh.setColorAt(i, tint);
        }
      }
      mesh.matrixAutoUpdate = false; mesh.castShadow = false; mesh.receiveShadow = piece.receive; mesh.renderOrder = piece.order; mesh.visible = false;
      target.add(mesh);
      return { mesh, piece };
    };
    const drawn = part.pieces.map((piece) => make(piece, home)), casts = part.casts.map((piece) => make(piece, shade));
    for (const { mesh } of casts) { mesh.castShadow = true; mesh.frustumCulled = true; }
    return { home, ready: () => { this.batches.set(key, { part, drawn, casts, shows: "" }); this.stale = true; this.group.add(home); this.castGroup.add(shade); } };
  }

  /** Lets a stand show another part, or nothing. */
  set(stand: Stand, batch: string | null, shown: boolean): void {
    if (stand.batch === batch && stand.shown === shown) return;
    stand.batch = batch; stand.shown = shown; this.stale = true;
  }

  /** A phone keeps decoded levels, but releases their graphics buffers when a new level replaces them. */
  trim(): void {
    if (!this.stale) return;
    const keep = new Set(this.stands.filter(stand => stand.shown).map(stand => stand.batch));
    for (const [key, batch] of this.batches) {
      // The street palms share their foliage with the entrance.
      if (keep.has(key) || !batch.resident || key.includes("palm")) continue;
      batch.resident = false;
      const used = new Set<Material>();
      for (const { mesh, piece } of batch.drawn) {
        piece.geometry.dispose();
        used.add(mesh.material as Material);
      }
      for (const mat of used) {
        for (const value of Object.values(mat)) if (value instanceof Texture && !value.isRenderTargetTexture) value.dispose();
        mat.dispose();
      }
    }
  }

  /** Puts the stands in view into the draws, the farthest first, for the soft rims of the leaves. */
  look(camera: Camera): void {
    this.group.updateWorldMatrix(true, false);
    this.frustum.setFromProjectionMatrix(place.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.group.matrixWorld));
    middle.setFromMatrixPosition(camera.matrixWorld); this.group.worldToLocal(middle);
    const seen = new Map<string, { stand: Stand; index: number; far: number }[]>();
    this.stands.forEach((stand, index) => {
      const batch = stand.shown && stand.batch !== null ? this.batches.get(stand.batch) : undefined;
      if (!batch || !this.frustum.intersectsSphere(sphere.copy(batch.part.sphere).applyMatrix4(stand.at))) return;
      const list = seen.get(stand.batch!) ?? [];
      if (!list.length) seen.set(stand.batch!, list);
      list.push({ stand, index, far: sphere.center.distanceToSquared(middle) });
    });
    for (const [key, batch] of this.batches) {
      const list = (seen.get(key) ?? []).sort((a, b) => b.far - a.far), shows = list.map(({ index }) => index).join();
      if (shows === batch.shows) continue;
      batch.shows = shows;
      if (list.length) batch.resident = true;
      fill(batch.drawn, list.map(({ stand }) => stand));
    }
  }

  /** Draws the shadow map again when something in it has changed, or the sun has moved for an eye `near` it. The depth buffer must be writable. */
  shade(renderer: WebGLRenderer, sun: DirectionalLight, near = true): void {
    const { shadowMap } = renderer;
    shadowMap.autoUpdate = false;
    if (sun.castShadow && (this.stale || near && this.moved(sun))) {
      this.stale = false;
      this.lit.subVectors(sun.position, sun.target.position); this.litAt.copy(sun.target.position);
      for (const [key, { casts }] of this.batches) {
        fill(casts, this.stands.filter((stand) => stand.shown && this.caster(stand) === key));
      }
      this.group.updateWorldMatrix(true, false);
      this.group.matrixWorld.decompose(this.castGroup.position, this.castGroup.quaternion, this.castGroup.scale);
      this.castSun.shadow = sun.shadow; this.castSun.position.copy(sun.position); this.castSun.target.position.copy(sun.target.position);
      shadowMap.needsUpdate = true;
      renderer.render(this.castScene, this.nowhere);
    }
    shadowMap.needsUpdate = false;
  }

  private moved(sun: DirectionalLight): boolean {
    return !this.litAt.equals(sun.target.position) || middle.subVectors(sun.position, sun.target.position).angleTo(this.lit) > SUN_STEP;
  }

  dispose(): void {
    const mats = new Set<Material>();
    for (const { drawn, casts } of this.batches.values()) for (const { mesh, piece } of [...drawn, ...casts]) {
      piece.geometry.dispose(); mats.add(mesh.material as Material).add(piece.material);
      if (mesh instanceof InstancedMesh) mesh.dispose();
    }
    for (const mat of mats) {
      for (const value of Object.values(mat)) if (value && typeof value === "object" && "isTexture" in value) (value as { dispose(): void }).dispose();
      mat.dispose();
    }
    this.batches.clear(); this.group.clear(); this.castScene.clear();
  }
}

function fill(draws: readonly Drawn[], stands: readonly Stand[]): void {
  for (const { mesh, piece } of draws) {
    const here = piece.trunk ? stands.filter((stand) => !stand.spec.crownOnly) : stands;
    mesh.visible = here.length > 0;
    if (!(mesh instanceof InstancedMesh) || piece.many) {
      if (here[0]) { mesh.matrix.multiplyMatrices(here[0].at, piece.own); mesh.matrixWorldNeedsUpdate = true; }
      continue;
    }
    mesh.count = here.length;
    here.forEach((stand, i) => {
      mesh.setMatrixAt(i, place.multiplyMatrices(stand.at, piece.own));
      if (mesh.instanceColor) mesh.setColorAt(i, stand.spec.paint === undefined ? tint.copy((piece.material as MeshStandardMaterial).color) : tint.setHex(stand.spec.paint));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
