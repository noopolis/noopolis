import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from "three";

// Batch solid parts by shape while keeping the owning group or agent for picking.
export function modelKit() {
  const group = new Group(),
    batches = new Map(),
    textures = [],
    finishes = [];
  const cube = new BoxGeometry(),
    pipe = new CylinderGeometry(1, 1, 1, 12);
  const crown = new IcosahedronGeometry(1, 1),
    tire = new TorusGeometry(1, 0.075, 5, 20),
    up = new Vector3(0, 1, 0);
  const finish = new MeshStandardMaterial({ roughness: 0.91, metalness: 0.02, flatShading: true });
  const pose = new Object3D();
  let owner;
  function part(shape, x, y, z, w, h, d, color, rotation = 0, quaternion) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    if (quaternion) pose.quaternion.copy(quaternion);
    else pose.rotation.set(0, rotation, 0);
    pose.updateMatrix();
    if (!batches.has(shape)) batches.set(shape, []);
    batches.get(shape).push({ matrix: pose.matrix.clone(), color: new Color(color), owner });
  }
  const box = (x, y, z, w, h, d, color, rotation) => part(cube, x, y, z, w, h, d, color, rotation);
  const tube = (x, y, z, radius, height, color) => part(pipe, x, y, z, radius, height, radius, color);
  const leaf = (x, y, z, w, h, d, color, rotation) => part(crown, x, y, z, w, h, d, color, rotation);
  const wheel = (x, y, z, r, color) => part(tire, x, y, z, r, r, r, color);
  function rod(a, b, r, color) {
    const start = new Vector3(...a),
      end = new Vector3(...b);
    const delta = end.clone().sub(start),
      length = delta.length();
    if (length < 0.001) return;
    const mid = start.add(end).multiplyScalar(0.5);
    part(
      pipe,
      mid.x,
      mid.y,
      mid.z,
      r,
      length,
      r,
      color,
      0,
      new Quaternion().setFromUnitVectors(up, delta.normalize()),
    );
  }
  function panel(x, y, z, w, h, draw, rotation = 0) {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = Math.max(80, Math.round((768 * h) / w));
    draw(canvas.getContext("2d"), canvas.width, canvas.height);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new MeshBasicMaterial({ map: texture, transparent: true, side: DoubleSide });
    const mesh = new Mesh(new PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    mesh.userData.owner = owner;
    group.add(mesh);
    textures.push(texture);
    finishes.push(material);
  }
  function build() {
    for (const [shape, parts] of batches) {
      const mesh = new InstancedMesh(shape, finish, parts.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.owners = parts.map((p) => p.owner);
      parts.forEach((p, i) => {
        mesh.setMatrixAt(i, p.matrix);
        mesh.setColorAt(i, p.color);
      });
      group.add(mesh);
    }
    return group;
  }
  function dispose() {
    const geometries = new Set([cube, pipe, crown, tire]);
    for (const mesh of group.children) {
      geometries.add(mesh.geometry);
      if (mesh.isInstancedMesh) mesh.dispose();
    }
    for (const item of [...geometries, ...textures, ...finishes, finish]) item.dispose();
    group.clear();
  }
  return {
    box,
    tube,
    leaf,
    wheel,
    rod,
    panel,
    build,
    dispose,
    tag(id) {
      owner = id;
    },
  };
}
