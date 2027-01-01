// The eye: white with a wet film, bent light through the cornea, iris with its own depth, shade and wet edge of the lids.
import { common, lights, seen } from './pass-glsl.ts'
export const eyeVert = /* glsl */ `${common}
in vec3 position; uniform vec3 uEyeAt[2]; uniform mat3 uEyeM[2]; uniform mat4 uViewProj; out vec3 vL; out vec3 vP; flat out int vS;
void main() { vS = gl_InstanceID; vL = position; vP = uEyeAt[vS] + uEyeM[vS] * (position * 0.001); gl_Position = uViewProj * vec4(vP, 1); }`
export const eyeFrag = /* glsl */ `${common}${lights}${seen}
in vec3 vL; in vec3 vP; flat in int vS; out vec4 o; uniform mat3 uEyeM[2]; uniform mat3 uLook[2]; uniform vec3 uEye; uniform vec4 uBall; // R, middle of the cornea ball, plane of the iris, size of the iris
uniform sampler2DArray uLidMap; uniform sampler2D uEyeMap; uniform vec2 uLids; uniform vec3 uGain; uniform vec3 uWhite; uniform mat3 uTurn; uniform vec3 uGlintAt; uniform vec3 uGlintX; uniform vec3 uGlintY; uniform vec3 uGlintCol;
// the window as the wet eye mirrors it: four panes, soft with the distance
float pane(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
vec3 window(vec3 R, float s) { float f = dot(R, uGlintAt); if (f <= 0.02) return vec3(0); vec2 q = vec2(dot(R, uGlintX), dot(R, uGlintY)) / f; vec2 h = vec2(length(uGlintX), length(uGlintY)); q /= h * h; float x = pane(q.x, -1.0, -0.06, s) + pane(q.x, 0.06, 1.0, s), y = pane(q.y, -1.0, 0.22, s) + pane(q.y, 0.34, 1.0, s); return uGlintCol * x * y * (0.75 + 0.25 * q.y); }
vec4 lids(vec3 d) { vec2 g = vec2(atan(d.x, d.z) / 2.7925, asin(clamp(d.y, -1.0, 1.0)) / 2.0944) + 0.5; float b = clamp(uLids[vS], 0.0, 1.0) * 4.0, k = min(floor(b), 3.0), at = float(vS * 5); return mix(texture(uLidMap, vec3(g, at + k)), texture(uLidMap, vec3(g, at + k + 1.0)), b - k); }
void main() {
  mat3 M = uEyeM[vS]; vec3 p = vL; float rr = length(p.xy); vec3 ns = normalize(p), nc = normalize(p - vec3(0, 0, uBall.y)); float w = p.z > 0.0 ? 1.0 - smoothstep(4.9, 6.1, rr) : 0.0; vec3 n = normalize(mix(ns, nc, w));
  vec3 hd = uLook[vS] * ns; vec4 lid = lids(hd); float low = lid.b * 5.0, up = lid.a * 5.0, ao = pow(lid.r, 1.35) * (1.0 - 0.60 * exp(-up / 1.4)) * (1.0 - 0.30 * exp(-low / 0.5)) * mix(0.5, 1.0, smoothstep(0.8, 7.0, low + up)); vec3 bent = uTurn * normalize(vec3(hd.x * 0.6, lid.g * 2.0 - 1.0, 0.7));
  // small waves in the wet film, and the wet edge that climbs up to the lower lid
  vec3 T = uTurn * normalize(vec3(0, 1, 0) - hd * hd.y); float px = length(fwidth(p)); vec3 q3 = p * 0.9; vec3 wave = vec3(sin(q3.y * 2.3 + 1.7 * sin(q3.x * 1.3)), sin(q3.x * 2.1 + 1.3 * sin(q3.y * 1.9 + 2.0)), 0) * 0.022 * (1.0 - w);
  vec3 N = normalize(M * (n + wave)), N1 = N; float edge = smoothstep(0.55, 0.05, low), edgeUp = smoothstep(0.35, 0.0, up); N1 = normalize(N + T * (edge * 0.9 - edgeUp * 0.4));
  vec3 V = normalize(uEye - vP); vec3 ex = M[0] * 0.0011, ey = M[1] * 0.0008; float sn = 0.25 * (lampSoft(vP + ex + ey, N) + lampSoft(vP - ex + ey * 0.4, N) + lampSoft(vP + ex * 0.3 - ey, N) + lampSoft(vP - ex * 0.5 - ey * 0.6, N)), under = (1.0 - 0.66 * exp(-up * up / 4.5)) * mix(0.75, 1.0, smoothstep(0.8, 7.0, low + up)); // lashes over the upper edge, narrow corners
  vec3 Lk = normalize(uLamp[0].at - vP), Ll = Lk * M; // lamp in the frame of the eye
  vec3 open = ao / (1.0 - vec3(0.55, 0.30, 0.22) * (1.0 - ao)), roomL = room(normalize(mix(N, bent, 0.5)), 1.0) * open;
  // white: light spreads below the surface, red the most
  vec4 wt = texture(uEyeMap, vec2(0.5 + 0.5 * clamp(atan(ns.x, ns.z) / 2.7925 + 0.5, 0.01, 0.99), 0.5 - asin(ns.y) / 2.7925)); vec3 soft = vec3(areaDiffuse(normalize(N + Lk * 0.45), vP, uLamp[0]), areaDiffuse(normalize(N + Lk * 0.30), vP, uLamp[0]), areaDiffuse(normalize(N + Lk * 0.22), vP, uLamp[0]));
  vec3 lamp = uLamp[0].col * mix(vec3(sn), pow(vec3(sn), vec3(0.75, 0.9, 1.0)), 0.7) * under; vec3 E = lamp * soft * 0.9 + roomL; for (int i = 1; i < uLamps; i++) E += uLamp[i].col * areaDiffuse(N, vP, uLamp[i]) * ao * 0.85;
  float corner = smoothstep(0.9, 0.0, low) * 0.35 + smoothstep(0.8, 0.0, up) * 0.25; vec3 white = wt.rgb * uWhite; float inner = smoothstep(5.8, 9.0, (vS == 0 ? 1.0 : -1.0) * p.x); vec3 col = mix(white, white * vec3(0.94, 0.62, 0.58), min(corner + inner * 0.28, 0.9)) * E * uGain.x; // pink towards the inner corner
  // iris behind the cornea
  float in_ = p.z > 0.0 ? 1.0 - smoothstep(4.85, 5.8, rr) : 0.0;
  if (in_ > 0.0) { vec3 d = refract(-(V * M), n, 1.0 / 1.336); float t = (uBall.z - p.z) / min(d.z, -0.15); vec2 q = p.xy + d.xy * t; float rho = length(q) / uBall.w; q *= min(1.0, 1.12 / max(rho, 1e-3)); vec2 iu = q / uBall.w / 1.15 * 0.5; vec2 gx = dFdx(p.xy) / uBall.w / 1.15, gy = dFdy(p.xy) / uBall.w / 1.15; vec2 at = vec2(clamp(iu.x + 0.5, 0.004, 0.996) * 0.5, 0.5 - iu.y);
    vec4 ir = textureGrad(uEyeMap, at, vec2(gx.x * 0.25, -gx.y * 0.5), vec2(gy.x * 0.25, -gy.y * 0.5)); float e = 1.5 / 512.0; vec2 slope = vec2(textureGrad(uEyeMap, at + vec2(e * 0.5, 0), vec2(gx.x * 0.25, 0), vec2(0, gy.y * 0.5)).a - ir.a, textureGrad(uEyeMap, at - vec2(0, e), vec2(gx.x * 0.25, 0), vec2(0, gy.y * 0.5)).a - ir.a) * 2.2; slope = clamp(slope, -0.6, 0.6);
    vec3 ni = M * normalize(vec3(-slope - q / uBall.w * 0.22, 1.0)); vec3 li = refract(-Ll, vec3(0, 0, 1), 1.0 / 1.336); float side = dot(q / uBall.w, -Ll.xy); float pool = max(0.76 + 0.75 * side, 0.3); // the cornea gathers the lamp on the far side of the iris
    vec3 Ei = lamp * areaDiffuse(ni, vP, uLamp[0]) * pool + roomL * (0.75 + 0.5 * (ir.a - 0.5)); for (int i = 1; i < uLamps; i++) Ei += uLamp[i].col * areaDiffuse(ni, vP, uLamp[i]) * ao * 0.8; vec3 ic = ir.rgb * Ei * uGain.y; col = mix(col, ic, in_); col *= 1.0 - 0.30 * exp(-pow((rr - 5.4) / 0.50, 2.0)); }
  // two mirrors: the smooth cornea and the softer film on the white; the lids stand in front of the room
  vec3 R = reflect(-V, N1); float s = dot(R, T), hu = up / sqrt(up * up + 5.0), hl = low / sqrt(low * low + 1.6); float free = (1.0 - smoothstep(-0.12, 0.22, s - hu)) * (1.0 - smoothstep(-0.10, 0.20, -s - hl)); free = mix(free, 1.0, edge * 0.35) * (1.0 - 0.8 * edgeUp);
  float rough = mix(0.16, 0.05, w); rough = min(1.0, sqrt(rough * rough + 0.10 * px)); vec3 S = vec3(0); for (int i = 0; i < uLamps; i++) S += areaShine(N1, V, vP, max(rough, 0.2), 0.025, uLamp[i]) * (i == 0 ? sn * 0.35 * (1.0 - w) : 0.25); float fr = 0.025 + 0.975 * pow(1.0 - max(dot(N1, V), 0.0), 5.0); S += window(R, 0.05 + rough * 1.2 + px * 0.8 + edge * 0.5) * min(fr, 0.3) * (1.0 - 0.8 * edge);
  vec2 ef = envFactor(rough, max(dot(N1, V), 0.05)); S += room(R, rough) * (0.025 * ef.x + min(ef.y, 0.25)) * 0.8; S = min(S, vec3(uGain.z)) * free; col += S;
  o = vec4(toScreen(col), 1); }`
