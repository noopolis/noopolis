// Measured on the outer skin in metres, before a car turns into its parking space.
// Sill, window ledge, front corner of the ledge, inboard limit. Each door edge then
// gives the longitudinal position at the sill, halfway up and at the glass.
import { MathUtils, type Vector3 } from "three";
import { STREET_CAR_IDS, STREET_CAR_SPECS, type StreetCarId } from "./street-car-catalog.ts";

type Edge = readonly [number, number, number];
type Profile = readonly [readonly [number, number, number, number], Edge, Edge, Edge?];
const DOORS: Record<StreetCarId, Profile> = {
  "estate-compact": [[.34, .977, .92, .74], [-.186, -.194, -.222], [.88, .887, .862], [-.927, -1.128, -1.10]],
  "estate-mid": [[.35, .984, .944, .75], [-.175, -.178, -.222], [.905, .917, .882], [-.952, -1.116, -1.133]],
  "suv-compact-a": [[.403, 1.17, 1.116, .77], [-.255, -.255, -.268], [.777, .801, .758], [-.944, -1.207, -1.245]],
  "suv-compact-b": [[.411, 1.12, 1.085, .77], [-.1, -.107, -.154], [.902, .909, .874], [-.924, -1.165, -1.18]],
  "hatch-compact-a": [[.338, .997, .972, .69], [-.57, -.609, -.564], [.676, .694, .661]],
  "hatch-compact-b": [[.322, .928, .844, .67], [-.54, -.602, -.62], [.683, .737, .74]],
  "hatch-city": [[.349, 1.052, .989, .61], [-.424, -.412, -.389], [.521, .585, .56]],
  "van-delivery-a": [[.574, 1.287, 1.223, .81], [.673, .632, .605], [1.525, 1.525, 1.525]],
  "saloon-mid": [[.34, .991, .962, .743], [-.28, -.268, -.245], [.772, .761, .74], [-.959, -1.075, -1.284]],
  "box-city": [[.345, 1.057, 1.04, .6], [-.276, -.264, -.241], [.743, .732, .711], [-.931, -1.025, -1.199]],
  "hatch-classic": [[.32, .908, .878, .66], [-.41, -.398, -.375], [.64, .629, .608]],
  "suv-large": [[.522, 1.218, 1.204, .84], [-.192, -.18, -.157], [.955, .944, .923], [-.9, -1.04, -1.303]],
  "pickup-crew": [[.525, 1.25, 1.217, .83], [.071, .083, .106], [1.18, 1.169, 1.148], [-1.272, -1.19, -1.039]],
};

// Creases split corners at the lip of an opening. A large adjacent triangle
// can carry the lip normal across most of a panel. Fit the crown in metres,
// after widening and before packing the normal for the instance buffer.
// Leave the returns, wheel wells and lip faces with their own normals.
export function panelNormal(id: StreetCarId, p: Vector3, n: Vector3): void {
  const { lengthM, widthM } = STREET_CAR_SPECS[id];
  const [[sill, belt]] = DOORS[id];
  const h = (p.y - sill) / (belt - sill);
  const x = 2 * Math.abs(p.x) / widthM, z = 2 * Math.abs(p.z) / lengthM;
  const front = Math.sign(p.z), side = Math.sign(p.x);
  const { smoothstep } = MathUtils;
  const below = 1 - smoothstep(h, .95, 1.12);
  const lid = below * smoothstep(z, .68, .85) * (1 - smoothstep(x, .83, 1.04)) * smoothstep(n.z * front, .23, .42);
  const flank = below * smoothstep(x, .76, .9) * (1 - smoothstep(z, .84, 1)) * smoothstep(n.x * side, .27, .49);
  const top = smoothstep(n.y, .64, .89) * smoothstep(h, .81, .97) * (1 - smoothstep(x, .69, 1));
  if (lid > 0) crown(n, lid, p.x * (.215 + .52 * smoothstep(x, .59, 1)),
    -.12 + .22 * smoothstep(h, -.11, .47) + .22 * smoothstep(h, .57, .98), front);
  if (flank > 0) crown(n, flank, side, -.18 + .24 * smoothstep(h, -.17, .54) + .36 * smoothstep(h, .57, .94),
    .036 * p.z + front * .46 * smoothstep(z, .72, 1));
  if (top > 0) crown(n, top, .13 * p.x, 1, .09 * p.z + front * .33 * smoothstep(z, .79, 1));
}

function crown(n: Vector3, weight: number, x: number, y: number, z: number): void {
  const k = weight / Math.sqrt(x * x + y * y + z * z);
  n.multiplyScalar(1 - weight);
  n.x += x * k;
  n.y += y * k;
  n.z += z * k;
  n.normalize();
}

// The same stations as the strips in the close files, in metres. From the
// middle out, the bottom of the opening rises 28 mm into the upright seam.
// Each row gives the bottom, lower half-width, top, upper half-width,
// bumper split and its outer end.
const GATES: Record<StreetCarId, readonly [number, number, number, number, number, number]> = {
  "hatch-compact-a": [.515, .496, .953, .519, .755, .653],
  "hatch-compact-b": [.536, .486, .930, .510, .683, .688],
  "hatch-city": [.587, .453, .897, .466, .694, .648],
  "estate-mid": [.625, .562, .958, .569, .806, .745],
  "estate-compact": [.625, .562, .970, .570, .806, .680],
  "suv-compact-a": [.613, .579, 1.214, .648, .939, .885],
  "suv-compact-b": [.641, .570, 1.126, .612, .864, .751],
  "van-delivery-a": [.610, .700, 1.304, .700, .760, .833],
  "saloon-mid": [.558, .586, .971, .601, .768, .748],
  "box-city": [.563, .490, 1.029, .502, .773, .625],
  "pickup-crew": [.742, .656, 1.229, .673, .952, .838],
  "suv-large": [.743, .658, 1.197, .675, .953, .840],
  "hatch-classic": [.538, .519, .890, .532, .748, .663],
};

const count = STREET_CAR_IDS.length;
const column = (index: number) => STREET_CAR_IDS.map(id => {
  const values = index === 4 ? GATES[id].slice(0, 4)
    : index === 5 ? [GATES[id][4], GATES[id][5], -.36 * STREET_CAR_SPECS[id].lengthM]
    : DOORS[id][index] ?? [-8, -8, -8];
  return `vec${values.length}(${values.map(x => x.toFixed(3)).join(",")})`;
}).join(", ");

// A continuous distance field lives on the paint. Integrate both edges of the
// 4.4 mm opening over a pixel, even if the pixel centre misses the opening.
export const DOOR_PAINT = `
flat varying int vCarBody;
const vec4 carBelt[${count}] = vec4[](${column(0)});
const vec3 carCentre[${count}] = vec3[](${column(1)});
const vec3 carFront[${count}] = vec3[](${column(2)});
const vec3 carRear[${count}] = vec3[](${column(3)});
const vec4 carGate[${count}] = vec4[](${column(4)});
const vec3 carSplit[${count}] = vec3[](${column(5)});
float carCurve(vec3 z, float t) {
  return mix(z.x, z.z, t) + (4. * t * (1.-t)) * (z.y - .5 * (z.x + z.z));
}
float carShut(vec3 p) {
  vec3 split = carSplit[vCarBody];
  vec4 belt = carBelt[vCarBody];
  vec3 height = vec3(belt.y, belt.z, belt.y + .035);
  vec3 t = clamp((p.y - belt.x) / (height - belt.x), 0., 1.);
  vec3 back = carRear[vCarBody];
  // The rear door turns around the wheel arch and then meets the pillar.
  float rear = mix(back.x, back.y, smoothstep(.13, .61, t.z)) + (back.z - back.y) * smoothstep(.61, 1., t.z);
  float middle = carCurve(carCentre[vCarBody], t.x);
  float front = carCurve(carFront[vCarBody], t.y);
  float bottom = belt.x - p.y;
  vec2 distanceToDoor = vec2(max(bottom, max(middle - p.z, p.z - front)),
    max(bottom, max(rear - p.z, p.z - middle)));
  vec2 ends = height.yz;
  if (back.x < -5.) distanceToDoor.y = 1.;
  float mask = smoothstep(belt.w - .03, belt.w, abs(p.x));
  if (p.z < split.z) {
    vec4 gate = carGate[vCarBody];
    float x = abs(p.x), u = clamp((p.y - gate.x - .028) / (gate.z - gate.x - .028), 0., 1.);
    float edge = mix(gate.y, gate.w, u * u);
    float v = min(x / gate.y, 1.);
    float low = gate.x + .028 * v*v*v*v;
    float lid = max(x - edge, low - p.y);
    float along = clamp((x - edge) / (split.y - edge), 0., 1.);
    float bumper = p.y - split.x + .046 * along;
    distanceToDoor = vec2(lid, bumper);
    ends = vec2(gate.z, x >= edge && x <= split.y ? gate.z : 0.);
    mask = 1.;
  }
  vec2 aa = max(.86 * fwidth(distanceToDoor), vec2(.0001));
  float halfGap = .0022;
  vec2 ink = smoothstep(-aa, aa, distanceToDoor + halfGap) - smoothstep(-aa, aa, distanceToDoor - halfGap);
  ink *= 1. - smoothstep(ends - .008, ends, vec2(p.y));
  return max(ink.x, ink.y) * mask;
}
`;
