// Measured on the outer skin in metres, before a car turns into its parking space.
// Sill, window ledge, front corner of the ledge, inboard limit. Each door edge then
// gives the longitudinal position at the sill, halfway up and at the glass.
import { STREET_CAR_IDS, type StreetCarId } from "./street-car-catalog.ts";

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

const rows = STREET_CAR_IDS.map(id => DOORS[id]);
const column = (index: number) => rows.map(row => {
  const values = row[index] ?? [-8, -8, -8];
  return `vec${values.length}(${values.map(x => x.toFixed(3)).join(",")})`;
}).join(", ");

// A continuous distance field lives on the paint. Integrate both edges of the
// 4.4 mm opening over a pixel, even if the pixel centre misses the opening.
export const DOOR_PAINT = `
flat varying int vCarBody;
const vec4 carBelt[${rows.length}] = vec4[](${column(0)});
const vec3 carCentre[${rows.length}] = vec3[](${column(1)});
const vec3 carFront[${rows.length}] = vec3[](${column(2)});
const vec3 carRear[${rows.length}] = vec3[](${column(3)});
float carCurve(vec3 z, float t) {
  return mix(z.x, z.z, t) + (4. * t * (1.-t)) * (z.y - .5 * (z.x + z.z));
}
float carShut(vec3 p) {
  vec4 belt = carBelt[vCarBody];
  vec3 height = vec3(belt.y, belt.z, belt.y + .035);
  vec3 t = clamp((p.y - belt.x) / (height - belt.x), 0., 1.);
  vec3 back = carRear[vCarBody];
  // The rear door turns around the wheel arch and then meets the pillar.
  float rear = mix(back.x, back.y, smoothstep(.13, .61, t.z)) + (back.z - back.y) * smoothstep(.61, 1., t.z);
  vec3 distanceToDoor = p.z - vec3(carCurve(carCentre[vCarBody], t.x), carCurve(carFront[vCarBody], t.y), rear);
  vec3 aa = max(.72 * fwidth(distanceToDoor), vec3(.0001));
  float halfGap = .0022;
  vec3 ink = smoothstep(-aa, aa, distanceToDoor + halfGap) - smoothstep(-aa, aa, distanceToDoor - halfGap);
  ink *= 1. - smoothstep(height - .008, height, vec3(p.y));
  return max(ink.x, max(ink.y, ink.z)) * smoothstep(belt.w - .03, belt.w, abs(p.x)) * smoothstep(belt.x, belt.x + .01, p.y);
}
`;
