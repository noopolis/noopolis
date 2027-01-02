// Single hairs, 48 bytes each, drawn as thin bands that face the eye. Light for each point of a hair, three shines, light that comes through the hair around it.
import { common, lights, pose } from './pass-glsl.ts'
// Only the hanging hair can reach the collar. Its distance from the neck varies across the back.
export const collarGLSL = /* glsl */ `float collar(inout vec3 P, mat4 rigid) {
  float inside = P.z + 0.095 - 12.0 * P.x * P.x + 0.35 * max(0.0, -0.17 - P.y);
  // A bowed forehead can be below the collar in chest space. Check height in head space too.
  float headY = dot(P - rigid[3].xyz, rigid[1].xyz);
  float low = 1.0 - smoothstep(-0.085, -0.05, max(P.y, headY));
  if (inside > 0.05) return low > 0.9 ? 0.0 : 1.0;
  P.z -= max(inside, 0.0) * low;
  return 1.0;
}`
export const strandVert = (seg: number): string => /* glsl */ `${common}${lights}${pose}${collarGLSL}
uniform highp usampler2D uHair; uniform sampler2DArray uBase; uniform mat4 uViewProj; uniform mat4 uRigid; uniform mat3 uTurn; uniform vec3 uEye; uniform float uDot; uniform float uWide; uniform float uFirst; uniform vec3 uTone; uniform vec3 uShines; uniform float uOpen; uniform vec2 uKeyFill; uniform float uThick; uniform float uMin; uniform vec3 uFaceTone; uniform vec3 uSide; uniform float uTail;
out vec3 vCol; out vec2 vSide; out float vA;
vec4 four(uint q) { ivec4 v = ivec4(int(q << 24) >> 24, int(q << 16) >> 24, int(q << 8) >> 24, int(q) >> 24); return vec4(v) / 63.5; }
float bell(float b, float x) { return exp(-0.5 * x * x / (b * b)) / (2.5066 * b); }
void main() { int id = gl_InstanceID + int(uFirst), W = textureSize(uHair, 0).x; int at = id * 3; ivec2 c = ivec2(at % W, at / W); uvec4 a = texelFetch(uHair, c, 0), b = texelFetch(uHair, c + ivec2(1, 0), 0), d = texelFetch(uHair, c + ivec2(2, 0), 0);
  int vid = int(a.x & 0xffffu), kind = int((a.x >> 16) & 0xffu); float seed = float(a.x >> 24) / 255.0; vec2 a2 = unpackHalf2x16(a.z), a3 = unpackHalf2x16(a.w), b0_ = unpackHalf2x16(b.x), b1_ = unpackHalf2x16(b.y), b2_ = unpackHalf2x16(b.z), b3_ = unpackHalf2x16(b.w); vec3 off = vec3(unpackHalf2x16(a.y), a2.x) * 0.001, P1 = vec3(a3, b0_.x) * 0.001, P2 = vec3(b0_.y, b1_) * 0.001, P3 = vec3(b2_, b3_.x) * 0.001; float len = a2.y * 0.001, r = b3_.y * 1e-6; vec2 pig = unpackHalf2x16(d.x); vec4 l0 = four(d.y), l1 = four(d.z);
  ivec2 pc = cell(vid); vec3 root = texelFetch(uPos, pc, 0).xyz; mat3 M = uTurn;
  if (kind > 0) { vec3 n0 = uTurn * texelFetch(uBase, ivec3(pc, 1), 0).xyz, n1 = texelFetch(uNor, pc, 0).xyz, ax = cross(n0, n1); float co = dot(n0, n1); if (dot(ax, ax) > 1e-7) { mat3 X = mat3(0, ax.z, -ax.y, -ax.z, 0, ax.x, ax.y, -ax.x, 0); M = (mat3(1.0) + X + X * X / (1.0 + max(co, -0.9))) * uTurn; } }
  int row = gl_VertexID >> 1; float side = float(gl_VertexID & 1) * 2.0 - 1.0, t = float(row) / float(${seg});
  float q = 1.0 - t; vec3 P = 3.0 * t * q * q * P1 + 3.0 * t * t * q * P2 + t * t * t * P3, T = 3.0 * q * q * P1 + 6.0 * t * q * (P2 - P1) + 3.0 * t * t * (P3 - P2); T = normalize(T + 1e-7);
  P = root + M * (off + P); T = normalize(M * T);
  float free_ = 1.0;
  if (kind == 0 && uTail > 0.0) free_ = collar(P, uRigid);
  vec3 V = normalize(uEye - P); float dist = length(uEye - P), dot_ = uDot * dist; // size of one dot of the picture here
  float thin = (kind == 0 ? 1.0 : mix(1.0, 0.7, t)), rb = r * uThick * uWide * thin, w = max(rb, dot_ * uMin); float stay = fract(seed * 97.0 + float(id) * 0.61803); if (stay > rb / w * 1.02 || free_ < 0.5) w = 0.0; // too thin for this distance: fewer hairs, not fainter ones
  vA = kind == 0 ? mix(1.0, 0.35, smoothstep(0.82, 1.0, t)) * mix(0.2, 1.0, smoothstep(0.0, 0.16, t)) : mix(kind == 2 ? 0.5 : 0.85, kind == 2 ? 0.12 : 0.3, smoothstep(0.4, 1.0, t)); w *= mix(1.0, 0.55, smoothstep(0.55, 1.0, t)); vSide = vec2(side, t);
  gl_Position = uViewProj * vec4(P + normalize(cross(T, V)) * side * w, 1);
  // colour of one hair from its pigment
  vec3 C = exp(-(vec3(1.45, 1.85, 2.45) + max(pig.x, 0.05) * vec3(0.95, 1.2, 1.55))) * uTone; C = min(C * (kind == 0 ? vec3(1) : kind == 1 ? uFaceTone : kind == 2 ? uFaceTone * 0.5 : vec3(0.45)), 0.95); if (kind > 1) C = mix(vec3(dot(C, vec3(0.3, 0.55, 0.15))), C, 0.55); // brows and lashes: darker and less yellow than the beard
  vec2 at_ = vec2(1); if (kind == 0) { vec3 gn = texelFetch(uBase, ivec3(pc, 1), 0).xyz; float flat_ = smoothstep(0.55, 0.92, abs(gn.x)) * (1.0 - smoothstep(0.15, 0.75, dot(uTurn * gn, V))); at_ = mix(vec2(1.0, mix(1.0, uSide.z, smoothstep(0.35, 0.85, gn.y))), uSide.xy, flat_); } // hair at the sides, seen along the skin: less shine and less light; the top gets its own share
  vec4 li = mix(l0, l1, smoothstep(0.0, 1.0, t * 1.1)); float far = 1.0 - sat(r * uThick / (dot_ * uMin) / 0.3); float matt = kind == 0 ? 1.0 : kind == 1 ? 0.4 : 0.15; float open = kind == 0 ? mix(0.06, 1.0, sat(li.x)) : mix(sat(li.x), 0.6, 0.5); vec3 lean = uTurn * li.yzw; vec3 sum = vec3(0); float sv = clamp(dot(T, V), -1.0, 1.0);
  for (int i = 0; i < uLamps; i++) { vec3 dl = uLamp[i].at - P; float dd = length(dl); vec3 L = dl / dd; float big = (length(uLamp[i].halfW) + length(uLamp[i].halfH)) * 0.5 / dd; vec3 E = uLamp[i].col * (length(uLamp[i].halfW) * length(uLamp[i].halfH) * 4.0 / PI) / (dd * dd + 0.5 * (dot(uLamp[i].halfW, uLamp[i].halfW) + dot(uLamp[i].halfH, uLamp[i].halfH)));
    float thr = sat(open + dot(lean, L)); if (kind == 0) thr = pow(thr, uOpen); float sl = clamp(dot(T, L), -1.0, 1.0), cl = sqrt(1.0 - sl * sl); vec3 Lp = L - T * sl, Vp = V - T * sv; float cp = dot(Lp, Vp) / sqrt(max(dot(Lp, Lp) * dot(Vp, Vp), 1e-5)); float ch = sqrt(sat(0.5 + 0.5 * cp)); float VL = dot(V, L); float cd = max(cos(0.5 * abs(asin(sv) - asin(sl))), 0.2); float b0 = 0.17, sp = sqrt(big * big * 0.1 + far * far * 0.36); // far away one hair stands for many, so its shine is as wide as theirs
     float h = sl + sv;
    float bR = sqrt(b0 * b0 + sp * sp), bT = sqrt(b0 * b0 * 0.25 + sp * sp), bB = sqrt(b0 * b0 * 4.0 + sp * sp); float fr = 0.046 + 0.954 * pow(1.0 - sqrt(sat(0.5 + 0.5 * VL)), 5.0);
    vec3 S = kind == 0 ? vec3(1.08, 0.94, 0.80) : vec3(1); S *= bell(bR, h - 0.07 * (1.0 + seed)) * 0.25 * ch * fr * uShines.x * at_.x * matt;
    S += bell(bB, h - 0.14) * exp(17.0 * cp - 16.78) * pow(1.0 - 0.046, 2.0) * 0.6 * pow(C, vec3(0.8 / cd)) * uShines.y * matt; S += bell(bT, h + 0.035) * exp(-3.65 * cp - 3.98) * 0.9 * pow(C, vec3(0.6 / cd)) * uShines.z * matt * thr;
    // light that was in other hairs before
    vec3 fake = normalize(V - T * sv); float df = mix(cl, sat((dot(fake, L) + 1.0) / 4.0), 0.33); S += sqrt(C) * (1.0 / PI) * df * pow(C, vec3(1.0 - 0.55 * thr));
    sum += E * PI * cl * S * thr * (kind == 0 ? uKeyFill.x : 1.0); }
  vec3 up = normalize(lean + vec3(0, 0.02, 0) + 0.15 * normalize(V - T * sv)); sum += room(up, 1.0) * (kind == 0 ? pow(open, max(uOpen, 1.0)) * uKeyFill.y * vec3(0.98, 1.0, 1.0) : vec3(open)) * (C * 1.35 + 0.014 * uShines.x); vCol = sum * at_.y; }`
export const strandFrag = /* glsl */ `${common}
in vec3 vCol; in vec2 vSide; in float vA; out vec4 o; uniform float uFade;
void main() { float x = vSide.x; float round_ = 0.72 + 0.42 * sqrt(max(1.0 - x * x, 0.0)); o = vec4(toScreen(vCol * round_), vA * uFade); }`
