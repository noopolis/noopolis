import { Quaternion, Vector3, type Mesh, type RawShaderMaterial } from "three";
import { alignment, facingHand, type Night, type Support } from "./sleep-poses.ts";

// Keep the outer points of the loaded head in bind space. The nape and crown
// roll onto different parts of the pillow. Include hair cards as well as skin.
// `headless`: clothes that wear a real head (true for the tall build). Its skull is the ball the neck is set by (flat-rig.ts).
export function pillowOutline(mesh: Mesh, headless?: boolean) {
  const pos = mesh.geometry.getAttribute("position"), joints = mesh.geometry.getAttribute("joints");
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const span = (material as RawShaderMaterial).uniforms?.["nearSpan"]?.value;
  const weights = mesh.geometry.getAttribute("weights");
  if (!pos || !joints || !weights || !span) return [];
  const rings = new Map<number, { x: number; z: number; max: number; index: number }[]>();
  for (let i = 0; i < pos.count; i++) {
    const first = joints.getX(i) & 127, second = joints.getY(i) & 127;
    if (first !== 54 && !(first >= 2 && first <= 5 && second === 54)) continue;
    const ring = Math.floor((pos.getY(i) * span[1] + span[0]) / .054);
    let views = rings.get(ring);
    if (!views) {
      views = Array.from({ length: 11 }, (_, i) => ({
        x: Math.sin((i - 5) * .42), z: -Math.cos((i - 5) * .42), max: -Infinity, index: -1,
      }));
      rings.set(ring, views);
    }
    const x = pos.getX(i), z = pos.getZ(i);
    for (const v of views) {
      const d = v.x * x + v.z * z;
      if (d > v.max) { v.max = d; v.index = i; }
    }
  }
  const indices = new Set(Array.from(rings.values()).flatMap(views => views.map(v => v.index)));
  const outline = Array.from(indices, i => {
    const point = new Vector3().fromBufferAttribute(pos, i).multiplyScalar(span[1]).addScalar(span[0]);
    let chest = 0;
    for (let k = 0; k < 4; k++) {
      const joint = joints.getComponent(i, k) & 127;
      if (joint >= 2 && joint <= 5) chest += weights.getComponent(i, k);
    }
    return { point, chest };
  });
  if (headless === undefined) return outline;
  const centre = headless ? new Vector3(0, 1.658, .032) : new Vector3(0, 1.567, .014), radius = headless ? .097 : .09;
  for (let ring = -2; ring <= 2; ring++) for (let view = 0; view < 11; view++) {
    const rise = ring * .5, side = (view - 5) * .42;
    outline.push({ point: new Vector3(Math.sin(side) * Math.cos(rise), Math.sin(rise), -Math.cos(side) * Math.cos(rise)).multiplyScalar(radius).add(centre), chest: 0 });
  }
  return outline;
}

const up = new Vector3(0, 1, 0), length = new Vector3(0, 0, 1), across = new Vector3(1, 0, 0);
const back = new Quaternion().setFromAxisAngle(across, Math.PI / 2)
  .multiply(new Quaternion().setFromAxisAngle(up, Math.PI));
const turn = (angle: number, rise: number, lean: number) => new Quaternion().setFromAxisAngle(up, lean)
  .multiply(new Quaternion().setFromAxisAngle(across, -rise))
  .multiply(new Quaternion().setFromAxisAngle(length, angle)).multiply(back);

// The resident's local +Z points to the pillow, +X to the left of the bed.
// Pin the skull to the pillow first. The waist and hips then follow the spine.
export function recline(n: Night, origin: Vector3, unit: number, ratio: number, spine: number,
  hips: Vector3, pelvis: Quaternion, chest: Quaternion, head: Quaternion) {
  const a = alignment(n), weight = n.strength, side = n.side;
  const scale = ratio / unit;
  const onSide = Math.abs(Math.sin(a.roll)), shoulder = Math.abs(Math.sin(a.chest));
  const bridge = Math.sin(Math.PI * a.hip);
  const height = (.139 + .043 * onSide + .017 * bridge) * ratio;
  const rise = .045 + .061 * shoulder + .071 * a.lean;
  const bend = .22 * side * a.lean;
  pelvis.slerp(turn(a.roll, rise, bend), weight);
  chest.slerp(turn(a.chest, rise + .038 * shoulder, bend), weight);
  head.slerp(turn(a.face, -.035, bend), weight);
  const at = (x: number, y: number, z: number) =>
    new Vector3(origin.x - x * unit, y * unit, origin.z - z * unit);
  hips.lerp(at(a.x, height / unit, a.z + spine / unit * Math.cos(rise)), weight);
  const skull = at(a.skull, .121 + .036 * shoulder + .126 * a.lean, a.z);
  const guide = (i: number, s: Vector3, h: Vector3, e: Vector3, w: Vector3, tip: Vector3,
    k: Vector3, f: Vector3, toe: Vector3, thigh: number, shin: number, palm: number): void => {
    const limb = a.limb(i);
    const top = .5 * (1 - i * Math.sin(a.chest));
    const leg = .5 * (1 - i * Math.sin(a.roll));
    const footSide = i * Math.cos(a.roll);
    const knee = h.clone().add(new Vector3(-Math.sin(limb.thigh) * thigh - footSide * .014 * ratio,
      0, -Math.cos(limb.thigh) * thigh));
    knee.y = (.092 + .136 * leg * onSide + .014 * (1 - onSide) + .064 * Math.max(0, -Math.cos(a.roll)) + .025 * bridge) * ratio;
    const heel = knee.clone().add(new Vector3(-Math.sin(limb.shin) * shin - footSide * .021 * ratio,
      0, -Math.cos(limb.shin) * shin));
    heel.y = (.083 + .127 * leg * onSide + .015 * bridge) * ratio;
    k.lerp(knee, weight);
    f.lerp(heel, weight);
    toe.lerp(heel.clone().add(new Vector3(-.119 * Math.sin(a.roll), .094 * Math.max(0, Math.cos(a.roll)),
      -.128).multiplyScalar(ratio)), weight);

    const outward = i * Math.cos(a.chest);
    const reach = limb.reach, raised = Math.abs(limb.high), armSide = limb.high < 0 ? -i : i;
    const face = a.strength("facing"), hold = a.strength("spoon", true);
    const embrace = hold * top;
    const cradle = i === -side ? a.strength("shoulder", true) : 0;
    const atShoulder = a.lean * top, tucked = a.lean * (1 - top);
    const hand = s.clone().add(new Vector3(-.41 * reach - outward * .031, 0,
      -.447 + Math.abs(reach) * .54).multiplyScalar(ratio));
    hand.y = (.067 + shoulder * top * .177 + .035 * (1 - shoulder)) * ratio;
    const toward = Math.sin(a.chest);
    hand.lerp(at(a.x + armSide * .249 * scale, .189 * scale, a.z + .052 * scale), raised);
    const contact = facingHand(side, palm / unit);
    hand.lerp(at(contact.x + side * .06 * (1 - face), contact.y, contact.z), i === side ? face : 0);
    hand.lerp(at(side * .174, .093, .292), i === side ? 0 : face);
    hand.lerp(at(a.x + side * .218, .206, .089), hold * (1 - top));
    hand.lerp(at(-side * .154, .488 * n.other, .621 * scale), embrace);
    hand.lerp(at(-side * .298, .216, .211 - .43 * Math.sin(Math.PI * cradle)), cradle);
    hand.lerp(at(side * .173, .110 * scale, .655 * scale), tucked);
    hand.lerp(at(-side * .123, .449 * n.other, .48 * n.other), atShoulder);
    w.lerp(hand, weight);
    const direction = new Vector3(-reach * .18 - outward * .022, -.012, -.115 + .16 * Math.abs(reach));
    direction.lerp(new Vector3(armSide * .038, .008, .137), raised);
    direction.lerp(new Vector3(side * .14, 0, 0), i === side ? Math.min(1, face * 1.65) : 0);
    direction.lerp(new Vector3(side * .051, -.012, .126), i === side ? 0 : face);
    direction.lerp(new Vector3(side * .087, -.042, -.088), Math.max(embrace, atShoulder));
    direction.lerp(new Vector3(side * .107, -.011, -.073), cradle);
    direction.lerp(new Vector3(-side * .038, .016, -.131), tucked);
    tip.lerp(hand.clone().addScaledVector(direction, ratio), weight);
    const pole = new Vector3(-outward * .42 - toward * .62, .095 + .08 * top, -.83);
    if (top < .5) pole.y += (.5 - top) * .87;
    pole.lerp(new Vector3(-armSide, .08, .03), raised);
    pole.lerp(new Vector3(-side * .36, .86, -.85), embrace);
    pole.lerp(new Vector3(0, .03, -1), atShoulder);
    pole.lerp(new Vector3(-side, .42, -.14), tucked);
    pole.lerp(new Vector3(0, -.024, 1), cradle);
    e.copy(pole);
  };
  // Carry the actual joint positions back to the cloth, in metres relative to
  // the pillow. The cover and the skin must agree even on a short arm.
  const supports: Support[] = [];
  n.supports = supports;
  function support(p: Vector3, radius: number, under = radius) {
    const x = (origin.x - p.x) / unit, z = (origin.z - p.z) / unit;
    supports.push({ x, z, height: radius ? (p.y + radius * ratio) / unit : 0, low: (p.y - under * ratio) / unit });
  }
  support(hips, .184);
  support(hips.clone().addScaledVector(length, .149 * ratio), .205);
  function relax(i: number, elbow: Vector3, wrist: Vector3, fingers: Vector3) {
    const lift = Math.abs(a.limb(i).high) * weight;
    const touch = i === side ? .65 * Math.min(1, a.strength("facing") * 1.65) * weight : 0;
    if (!lift) return touch;
    const axis = wrist.clone().sub(elbow).normalize();
    const forearm = wrist.clone().addScaledVector(axis, .128 * ratio);
    fingers.lerp(forearm, .80 * lift);
    return .23 * lift + touch;
  }
  return { skull, guide, support, relax };
}
