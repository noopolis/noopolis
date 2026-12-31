// The splinters of glass and plastic a crash throws on the road (layout/car-crash-scene.ts), in one draw, and the wet
// stains under the broken fronts. A crumb of glass is a flat little stone that glints; it flies to its place and stays.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OctahedronGeometry, Quaternion, Vector3 } from "three";
import { pieceSweepState, type CrashPiece, type CrashStain, type DebrisSweep } from "../layout/index.ts";
import { eyeDepth, eyeDepthUniform } from "./eye-depth.ts";

const TINT: Readonly<Record<CrashPiece["kind"], number>> = { glass: 0xb9cdc9, amber: 0xd06a10, red: 0x9c1414, plastic: 0x26282b };
const UP = new Vector3(0, 1, 0);

/** A splinter: a stone of eight faces with no two sides alike. */
function splinter(): BufferGeometry {
  const shape = new OctahedronGeometry(1, 0), at = shape.getAttribute("position");
  for (let i = 0; i < at.count; i++) { const x = at.getX(i), z = at.getZ(i); at.setXYZ(i, x > .5 ? .95 : x < -.5 ? -.8 : z * -.38, at.getY(i), z > .5 ? .9 : z < -.5 ? -.6 : x * .34); }
  return shape;
}

/** The outline of a stain, a metre wide: a pool with a few arms, soft at its rim. */
function pool(): BufferGeometry {
  const around = 48, at = [0, 0, 0], wet = [1, 1, 1, 1], index: number[] = [];
  for (const [far, tone] of [[.88, .95], [1, 0]] as const) for (let i = 0; i < around; i++) {
    const a = i / around * Math.PI * 2, r = .5 * far * (.78 + .13 * Math.sin(a * 3 + 1) + .09 * Math.sin(a * 5 + 2.4) + .05 * Math.sin(a * 11));
    at.push(Math.cos(a) * r, 0, Math.sin(a) * r * .72); wet.push(1, 1, 1, tone);
  }
  for (let i = 0; i < around; i++) { const n = (i + 1) % around, a = 1 + i, b = 1 + n, c = a + around, d = b + around; index.push(0, b, a, a, b, c, b, d, c); }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(at), 3)); geometry.setAttribute("color", new BufferAttribute(Float32Array.from(wet), 4));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

export class CrashPieces {
  readonly mesh: InstancedMesh;
  readonly pools: readonly Mesh[];
  private readonly stains: readonly CrashStain[];
  private readonly place = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly pieces: readonly CrashPiece[];
  private readonly unit: number;

  /** `unit` is how many metres a unit of the scene has. */
  constructor(pieces: readonly CrashPiece[], unit: number, depth: { value: number[] }, stains: readonly CrashStain[] = []) {
    this.pieces = pieces; this.unit = unit; this.stains = stains;
    const material = new MeshStandardMaterial({ roughness: .22, metalness: 0, flatShading: true });
    const compile: MeshStandardMaterial["onBeforeCompile"] = (shader) => {
      shader.uniforms["eyeDepth"] = depth;
      shader.vertexShader = `${eyeDepthUniform}\n${shader.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>\n${eyeDepth}`)}`;
    };
    material.onBeforeCompile = compile;
    if (stains.length) {
      const wet = new MeshStandardMaterial({ color: 0x08090a, roughness: .24, transparent: true, opacity: .44, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      wet.onBeforeCompile = compile;
      const outline = pool();
      this.pools = stains.map(({ at, turn }) => { const mesh = new Mesh(outline, wet); mesh.position.set(at[0] / unit, .003 / unit, at[1] / unit); mesh.rotation.y = turn; mesh.renderOrder = 1; mesh.frustumCulled = false; return mesh; });
    } else {
      this.pools = [];
    }
    this.mesh = new InstancedMesh(splinter(), material, Math.max(1, pieces.length));
    this.mesh.frustumCulled = false;
    const color = new Color();
    pieces.forEach(({ kind }, i) => { this.mesh.setColorAt(i, color.setHex(TINT[kind])); });
  }

  /** Puts every piece where it is `t` seconds after the start of the crash, fading swept pieces behind the crew. */
  at(t: number, sweep?: DebrisSweep): void {
    this.stains.forEach(({ at: sa, start, grows, size }, i) => {
      const f = Math.max(0, Math.min(1, (t - start) / grows)), sw = pieceSweepState(sa[0], sa[1], t, sweep), mesh = this.pools[i]!;
      mesh.visible = f > 0 && sw.keep > 1e-3;
      mesh.scale.setScalar(Math.max(1e-6, Math.sqrt(f) * sw.keep * size / this.unit));
      mesh.updateMatrixWorld();
    });
    const { pieces, unit, place, turn } = this, at = new Vector3(), size = new Vector3();
    pieces.forEach(({ from, to, start, flight, size: wide, turn: way, kind }, i) => {
      const f = Math.min(1, (t - start) / flight), sw = pieceSweepState(to[0], to[2], t, sweep), shown = f > 0 ? wide / unit / 2 * sw.keep : 0;
      at.set(from[0] + (to[0] - from[0]) * f + sw.dx, f < 1 ? from[1] * (1 - f * f) : to[1], from[2] + (to[2] - from[2]) * f + sw.dz).divideScalar(unit);
      size.set(shown, shown * (f < 1 ? .8 : kind === "plastic" ? .22 : .5), shown * (kind === "plastic" ? .45 : .8));
      this.mesh.setMatrixAt(i, place.compose(at, turn.setFromAxisAngle(UP, way + (1 - Math.max(0, f)) * 9), size));
    });
    this.mesh.count = pieces.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const { geometry, material } of this.pools.slice(0, 1)) { geometry.dispose(); (material as MeshStandardMaterial).dispose(); }
    this.mesh.geometry.dispose(); (this.mesh.material as MeshStandardMaterial).dispose(); this.mesh.dispose();
  }
}
