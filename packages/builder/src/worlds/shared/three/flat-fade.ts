import { DirectionalLight, HemisphereLight, Mesh, Scene, Vector4, type Camera, type Material, type Object3D, type WebGLRenderer } from "three";
import { clearRetryPause, nextRetryAt, nowMs } from "../../core/index.ts";
import { PATIENCE_MS } from "./flat-patience.ts";
import { notifyLibrary } from "./library/frame.ts";
import { lodFadeChunk } from "./shader-chunks.ts";

// A zero-area scissor can discard the draw before the driver creates its
// pipeline. Use one covered pixel and keep the caller's viewport intact.
export function primeRoom(renderer: WebGLRenderer, camera: Camera, probe: Scene, mesh: Mesh): void {
  const scissor = renderer.getScissor(new Vector4()), enabled = renderer.getScissorTest();
  const culled = mesh.frustumCulled, visible = mesh.visible;
  mesh.frustumCulled = false;
  mesh.visible = true;
  try {
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, 1, 1);
    renderer.render(probe, camera);
  } finally {
    renderer.setScissor(scissor);
    renderer.setScissorTest(enabled);
    mesh.frustumCulled = culled;
    mesh.visible = visible;
  }
}

let fades = 0;
// Both sides draw through the current camera. Positive and negative shares
// select complementary cells of the same screen-space matrix.
export class RoomFade {
  readonly near = { value: 0 };
  readonly far = { value: -1 };
  private updated = 0;
  private toward = false;
  private readonly originals = new Map<Mesh, Material | Material[]>();
  private readonly copies = new Map<Material, Material>();
  private readonly primed = new WeakSet<Mesh>();
  private readonly watched = new Set<Mesh>();
  private compiling: { mesh: Mesh; since: number; done: boolean } | null = null;
  /** After a program or a first drawing that threw: from when on it tries again. */
  private readonly pause = `fade:${++fades}`;
  private again = 0;
  private readonly probe = new Scene();
  private readonly lights = new Scene().add(new HemisphereLight(), new DirectionalLight());

  get active(): boolean { return this.near.value !== Number(this.toward); }
  get warming(): boolean { return this.watched.size > 0 || this.compiling !== null; }
  /** It waits for the end of a pause, or for a program that hangs. That one is not asked for again; the page hears of it if it comes. */
  get stuck(): boolean {
    const { compiling: job } = this, now = nowMs();
    return job ? !job.done && now - job.since >= PATIENCE_MS : this.watched.size > 0 && now < this.again;
  }
  /** Ready for a step that only a painted frame takes. */
  get busy(): boolean { return this.warming && !this.stuck && this.compiling?.done !== false; }

  request(close: boolean, now = performance.now(), immediate = false): number {
    const delta = Math.max(0, now - this.updated) / 220;
    this.updated = now;
    if (immediate) this.near.value = Number(close);
    else if (this.active) this.near.value = Math.max(0, Math.min(1, this.near.value + (this.toward ? delta : -delta)));
    this.toward = close;
    this.far.value = this.near.value - 1;
    if (!this.active && this.originals.size) this.restore();
    return this.near.value;
  }

  private copyOf(base: Material): Material {
    const known = this.copies.get(base);
    if (known) return known;
    const copy = base.clone();
    copy.customProgramCacheKey = () => base.customProgramCacheKey() + "/room";
    copy.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile(shader, renderer);
      shader.uniforms["lodFade"] = this.far;
      shader.uniforms["lodOrigin"] = { value: [0, 0] };
      shader.fragmentShader = shader.fragmentShader.replace(/void main\s*\(\s*\)\s*\{/,
        lodFadeChunk + "\nvoid main(){ if(lodHidden()) discard;");
    };
    this.copies.set(base, copy);
    return copy;
  }

  private maskedMaterial(material: Material | Material[]): Material | Material[] {
    return Array.isArray(material) ? material.map(m => this.copyOf(m)) : this.copyOf(material);
  }

  // Record meshes on the far character so their /room fade materials compile and prime
  // one mesh per frame ahead of the first crossing, then reuse them on every crossing.
  watch(holder: Object3D): void {
    holder.traverse(object => {
      if (object instanceof Mesh && this.compiling?.mesh !== object && !this.primed.has(object)) this.watched.add(object);
    });
  }

  // Authored characters can share materials with a second instance outside.
  // Borrow the cached /room copy only for the frames in which both bodies draw.
  mask(holder: Object3D): void {
    holder.traverse(object => {
      if (!(object instanceof Mesh) || this.originals.has(object)) return;
      this.originals.set(object, object.material);
      object.material = this.maskedMaterial(object.material);
    });
  }

  warmStep(renderer: WebGLRenderer, camera: Camera): boolean {
    if (typeof renderer.compileAsync !== "function") {
      for (const mesh of this.watched) this.primed.add(mesh);
      this.watched.clear();
      return false;
    }
    const job = this.compiling, mesh = job ? job.mesh : this.watched.values().next().value;
    if (job && !job.done) return true;
    if (!mesh || this.stuck) return false;
    this.watched.delete(mesh);
    this.compiling = null;
    const orig = this.originals.get(mesh) ?? mesh.material;
    mesh.material = this.maskedMaterial(orig);
    this.probe.children = job ? [...this.lights.children, mesh] : [mesh];
    try {
      if (job) {
        primeRoom(renderer, camera, this.probe, mesh);
        this.primed.add(mesh); clearRetryPause(this.pause);
      } else {
        const asked = { mesh, since: nowMs(), done: false };
        const done = (): void => { if (this.compiling === asked) { asked.done = true; notifyLibrary(); } };
        void renderer.compileAsync(this.probe, camera, this.lights).then(done, done);
        this.compiling = asked;
      }
    } catch {
      this.watched.add(mesh); this.again = nextRetryAt(this.pause);
    } finally {
      this.probe.children = [];
      mesh.material = this.originals.has(mesh) ? this.maskedMaterial(orig) : orig;
    }
    return true;
  }

  restore(): void {
    for (const [mesh, material] of this.originals) mesh.material = material;
    this.originals.clear();
  }

  dispose(): void {
    this.restore();
    for (const copy of this.copies.values()) copy.dispose();
    this.copies.clear();
    this.watched.clear();
    this.compiling = null;
    this.again = 0; clearRetryPause(this.pause);
    for (const light of this.lights.children) (light as HemisphereLight | DirectionalLight).dispose();
  }
}
