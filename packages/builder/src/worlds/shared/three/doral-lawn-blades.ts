// Short grass on the arrival lawn: instanced crossed cards with a small picture of blades drawn here, so they cost no download.
// Each tuft stands on a lawn triangle and reads the baked shade of that spot through its own second texture coordinate.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshStandardMaterial, Quaternion, RepeatWrapping, Vector3, type Object3D,
} from "three";

const TUFTS = 34_000, CARD_W = 0.25, CARD_H = 0.049;
// Where the drive is seen from (metres in the part, y up): dense tufts there, fewer and wider ones farther away.
const VIEW_X = 56, VIEW_Z = 0.9, NEAREST = 3.4, FARTHEST = 34;
export const LAWN_BLADES = "doral-lawn-blades";

interface Spot { y: number; u: number; v: number }
type Triangle = readonly [xyz: Float32Array, uv: Float32Array];

/** A repeatable random series, so every visit draws the same lawn. */
function series(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function trianglesOf(root: Object3D, material: RegExp): Triangle[] {
  const out: Triangle[] = [], p = new Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || Array.isArray(obj.material) || !(obj.material instanceof MeshStandardMaterial) || !material.test(obj.material.name)) return;
    const geometry = obj.geometry as BufferGeometry, pos = geometry.getAttribute("position"), uv = geometry.getAttribute("uv1");
    const index = geometry.getIndex(), count = index ? index.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      const xyz = new Float32Array(9), st = new Float32Array(6);
      for (let k = 0; k < 3; k++) {
        const v = index ? index.getX(i + k) : i + k;
        p.fromBufferAttribute(pos, v).applyMatrix4(obj.matrixWorld);
        xyz.set([p.x, p.y, p.z], k * 3);
        if (uv) st.set([uv.getX(v), uv.getY(v)], k * 2);
      }
      out.push([xyz, st]);
    }
  });
  return out;
}

// A tuft can face any direction. Keep its circumscribed circle clear of
// the stone, including sloping kerbs and joints narrower than a tuft.
function reachesKerb(kerb: readonly Triangle[], x: number, z: number, radius: number): boolean {
  for (const [t] of kerb) {
    if (x + radius < Math.min(t[0]!, t[3]!, t[6]!) || x - radius > Math.max(t[0]!, t[3]!, t[6]!)
      || z + radius < Math.min(t[2]!, t[5]!, t[8]!) || z - radius > Math.max(t[2]!, t[5]!, t[8]!)) continue;
    for (let i = 0; i < 9; i += 3) {
      const j = (i + 3) % 9, dx = t[j]! - t[i]!, dz = t[j + 2]! - t[i + 2]!;
      const ax = x - t[i]!, az = z - t[i + 2]!;
      const along = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz || 1)));
      if ((ax - along * dx) ** 2 + (az - along * dz) ** 2 <= radius * radius) return true;
    }
  }
  return false;
}

function spotOn(triangles: readonly Triangle[], x: number, z: number): Spot | null {
  for (const [t, st] of triangles) {
    const ax = t[0]!, az = t[2]!, bx = t[3]! - ax, bz = t[5]! - az, cx = t[6]! - ax, cz = t[8]! - az;
    const area = bx * cz - cx * bz;
    if (Math.abs(area) < 1e-6) continue;
    const b = ((x - ax) * cz - cx * (z - az)) / area, c = (bx * (z - az) - (x - ax) * bz) / area, a = 1 - b - c;
    if (a < 0 || b < 0 || c < 0) continue;
    return { y: t[1]! * a + t[4]! * b + t[7]! * c, u: st[0]! * a + st[2]! * b + st[4]! * c, v: st[1]! * a + st[3]! * b + st[5]! * c };
  }
  return null;
}

/** A 128 x 32 picture of twenty bent blades, dark at the root. Its small sizes keep the same cover, so far grass does not thin out. */
function bladePicture(random: () => number): DataTexture {
  const w = 128, h = 32, level = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) level.set([0.5, 0.5, 0.5, 0], i * 4);
  for (let b = 0; b < 20; b++) {
    const x0 = (b + random()) / 20 * w, tall = h * (0.55 + 0.45 * random()), lean = (random() - 0.5) * 46, half = 1.7 + random() * 1.3, light = 0.34 + 1.40 * random() ** 1.8;
    for (let y = 0; y < tall; y++) {
      const t = y / tall, x = x0 + lean * t * t, wide = half * (1 - 0.75 * t * t), shade = light * (0.34 + 0.78 * Math.min(1, t * 1.5));
      for (let k = Math.floor(x - wide); k <= x + wide; k++) {
        level.set([shade * 1.04, shade, shade * 0.92, Math.min(1, wide + 0.5 - Math.abs(k - x))], (y * w + ((k % w) + w) % w) * 4);
      }
    }
  }
  const bytes = (data: Float32Array): Uint8Array => Uint8Array.from(data, (v) => Math.max(0, Math.min(255, Math.round(v * 204))));
  const share = (data: Float32Array, gain: number): number => { let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i]! * gain >= 0.5) n++; return n / (data.length / 4); };
  const full = share(level, 1), mipmaps: { data: Uint8Array; width: number; height: number }[] = [];
  for (let data = level, width = w, height = h; ;) {
    let gain = 1;
    while (gain < 6 && share(data, gain) < full) gain += 0.1;
    mipmaps.push({ data: bytes(data.map((v, i) => (i % 4 === 3 ? Math.min(1, v * gain) * 1.25 : v))), width, height });
    if (width === 1 && height === 1) break;
    const nw = Math.max(1, width >> 1), nh = Math.max(1, height >> 1), next = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) for (let c = 0; c < 4; c++) {
      const at = (dx: number, dy: number): number => data[(Math.min(height - 1, y * (height / nh) + dy) * width + Math.min(width - 1, x * (width / nw) + dx)) * 4 + c]!;
      next[(y * nw + x) * 4 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
    }
    data = next; width = nw; height = nh;
  }
  const picture = new DataTexture(mipmaps[0]!.data, w, h);
  picture.mipmaps = mipmaps;
  picture.wrapS = RepeatWrapping; picture.magFilter = LinearFilter; picture.minFilter = LinearMipmapLinearFilter;
  picture.needsUpdate = true;
  return picture;
}

/** Two crossed upright cards of blades, 6 cm tall. */
function tuftGeometry(): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  for (const [dx, dz, shift] of [[1, 0, 0], [0, 1, 0.5]] as const) {
    const at = pos.length / 3;
    for (const [side, up] of [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const) {
      pos.push(dx * side * CARD_W / 2, up * CARD_H - 0.003, dz * side * CARD_W / 2);
      uv.push(side / 2 + 0.5 + shift, up);
    }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(pos.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  return geometry;
}

/** Closes the 27 cm triangular seam in Arrival_BermudaLawn along (28, 9.2) to (56, 4.93..5.20). */
function closeLawnSeam(root: Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || Array.isArray(obj.material) || !(obj.material instanceof MeshStandardMaterial) || !/bermudalawn$/i.test(obj.material.name)) return;
    const pos = obj.geometry.getAttribute("position");
    if (!pos) return;
    let target: [number, number, number] | null = null;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (Math.abs(x - 56) < 0.08 && Math.abs(z - 4.93) < 0.08 && y > 0.35) { target = [x, y, z]; break; }
    }
    if (!target) return;
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getX(i) - 56) < 0.08 && Math.abs(pos.getZ(i) - 5.20) < 0.08 && pos.getY(i) < 0.35) {
        pos.setXYZ(i, target[0], target[1], target[2]);
        moved = true;
      }
    }
    if (moved) { pos.needsUpdate = true; obj.geometry.computeVertexNormals(); }
  });
}

/** Adds the blades to the loaded arrival part, before its materials are refined. */
export function addLawnBlades(root: Object3D): void {
  closeLawnSeam(root);
  root.updateMatrixWorld(true);
  const lawn = trianglesOf(root, /bermudalawn$/i), mulch = trianglesOf(root, /mulch/i), kerb = trianglesOf(root, /granitekerb/i);
  if (!lawn.length) return;
  const random = series(20261222), geometry = tuftGeometry();
  // The mean colour of the scanned lawn picture (linear), so blades and picture are one lawn.
  const material = new MeshStandardMaterial({ name: "Arrival_BermudaLawnBlades", color: 0xffffff, map: bladePicture(random), alphaTest: 0.5, side: DoubleSide, roughness: 0.92, metalness: 0 });
  const mesh = new InstancedMesh(geometry, material, TUFTS), shade = new Float32Array(TUFTS * 2);
  const place = new Matrix4(), turn = new Quaternion(), up = new Vector3(0, 1, 0), at = new Vector3(), size = new Vector3(), tint = new Color();
  let n = 0;
  for (let tries = 0; tries < TUFTS * 6 && n < TUFTS; tries++) {
    const r = (NEAREST ** 0.45 + random() * (FARTHEST ** 0.45 - NEAREST ** 0.45)) ** (1 / 0.45), a = random() * Math.PI * 2;
    if (Math.cos(a) > -0.35 && random() > 0.12) continue; // the drive is seen toward -x: elsewhere a few tufts are enough
    const x = VIEW_X + Math.cos(a) * r, z = VIEW_Z + Math.sin(a) * r, spot = spotOn(lawn, x, z);
    // The edge of the mulch is loose; the kerb has a clean cut.
    if (!spot || spotOn(mulch, x + (random() - 0.5) * 0.45, z + (random() - 0.5) * 0.45) || spotOn(kerb, x, z)) continue;
    // Far tufts are wider and lower, until the picture on the ground is all that is left: no edge shows.
    const wide = Math.min(2.2, Math.max(1, r / 9)) * (0.8 + random() * 0.45), tall = Math.min(1, Math.max(0.12, (FARTHEST - r) / 16)) * (0.7 + random() * 0.55);
    if (reachesKerb(kerb, x, z, wide * CARD_W / 2)) continue;
    mesh.setMatrixAt(n, place.compose(at.set(x, spot.y, z), turn.setFromAxisAngle(up, random() * Math.PI * 2), size.set(wide, tall, wide)));
    const light = 0.78 + random() * 0.5, dry = random() < 0.10 ? random() : 0;
    mesh.setColorAt(n, tint.setRGB(0.066 * light * (1 + dry * 0.8), 0.122 * light * (1 + dry * 0.06), 0.0085 * light * (1 + dry * 1.2)));
    shade.set([spot.u, spot.v], n * 2);
    n++;
  }
  mesh.count = n;
  mesh.name = LAWN_BLADES;
  geometry.setAttribute("uv1", new InstancedBufferAttribute(shade, 2));
  root.add(mesh);
}

/** Blades are only worth their triangles close by (distance from the eye in metres of the part). */
export function showLawnBlades(root: Object3D, eye: Vector3): void {
  const blades = root.getObjectByName(LAWN_BLADES);
  if (blades) blades.visible = Math.hypot(eye.x - VIEW_X, eye.y - 1.8, eye.z - VIEW_Z) < 40;
}
