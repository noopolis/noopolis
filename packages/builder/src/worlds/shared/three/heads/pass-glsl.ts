// The steps before the picture: pose, depth from the main lamp, light laid out on the skin, soft copies of it.
export const LAMPS = 2, RAYS = 4;

export const common = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
#define PI 3.14159265
float sat(float x) { return clamp(x, 0.0, 1.0); } vec3 sat(vec3 x) { return clamp(x, 0.0, 1.0); }
vec3 toScreen(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
`

export const lights = /* glsl */ `
struct Lamp { vec3 at; vec3 halfW; vec3 halfH; vec3 col; };
uniform Lamp uLamp[${LAMPS}]; uniform int uLamps; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uUp; uniform sampler2D uLtc1; uniform sampler2D uLtc2;
// light of the room from one direction, softened by the shine width
vec3 room(vec3 d, float rough) { float w = smoothstep(-0.55 - 0.4 * rough, 0.75 + 0.4 * rough, -dot(d, uUp)); return mix(uGround, uSky, smoothstep(-0.7, 0.7, dot(d, uUp)) * (1.0 - w)); }
vec3 edgeForm(vec3 a, vec3 b) { float x = dot(a, b), y = abs(x); float p = 0.8543985 + (0.4965155 + 0.0145206 * y) * y, q = 3.4175940 + (4.1616724 + y) * y, v = p / q; float t = x > 0.0 ? v : 0.5 * inversesqrt(max(1.0 - x * x, 1e-7)) - v; return cross(a, b) * t; }
float sphereForm(vec3 f) { float l = length(f); return max((l * l + f.z) / (l + 1.0), 0.0); }
float area(vec3 N, vec3 V, vec3 P, mat3 inv, Lamp k) {
  vec3 T1 = normalize(V - N * dot(V, N)), T2 = -cross(N, T1); mat3 m = inv * transpose(mat3(T1, T2, N));
  vec3 a = normalize(m * (k.at + k.halfW - k.halfH - P)), b = normalize(m * (k.at - k.halfW - k.halfH - P)), c = normalize(m * (k.at - k.halfW + k.halfH - P)), d = normalize(m * (k.at + k.halfW + k.halfH - P));
  return sphereForm(edgeForm(a, b) + edgeForm(b, c) + edgeForm(c, d) + edgeForm(d, a)); }
float areaDiffuse(vec3 N, vec3 P, Lamp k) { vec3 V = abs(N.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0); return area(N, V, P, mat3(1.0), k); }
vec3 areaShine(vec3 N, vec3 V, vec3 P, float rough, float f0, Lamp k) {
  vec2 uv = vec2(rough, sqrt(1.0 - sat(dot(N, V)))) * (63.0 / 64.0) + 0.5 / 64.0; vec4 t1 = texture(uLtc1, uv), t2 = texture(uLtc2, uv);
  mat3 inv = mat3(vec3(t1.x, 0, t1.y), vec3(0, 1, 0), vec3(t1.z, 0, t1.w)); return k.col * (f0 * t2.x + (1.0 - f0) * t2.y) * area(N, V, P, inv, k); }
vec2 envFactor(float rough, float nv) { vec4 r = rough * vec4(-1, -0.0275, -0.572, 0.022) + vec4(1, 0.0425, 1.04, -0.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; return vec2(-1.04, 1.04) * a + r.zw; }
`

// how much of the main lamp a point sees: the depth pictures from the lamp, for eyes and shirt
export const seen = /* glsl */ `
uniform sampler2D uDepth; uniform mat4 uRayView[${RAYS}]; uniform vec3 uRayDir[${RAYS}]; uniform int uRays; uniform float uTile;
float lampSeen(vec3 P, vec3 N, int taps) { float a0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, s = 0.0, w = 0.0;
  for (int i = 0; i < uRays; i++) { float g = max(dot(N, uRayDir[i]), 0.0) + 0.05; vec3 q = (uRayView[i] * vec4(P + N * 0.0008, 1)).xyz; float h = 0.0; if (max(abs(q.x), abs(q.y)) > 0.98) h = float(taps); else for (int j = 0; j < taps; j++) { float a = a0 + float(j) * 2.39996 + float(i), r = 1.6 * sqrt((float(j) + 0.5) / float(taps)); vec2 t = clamp((q.xy * 0.5 + 0.5) * uTile + vec2(cos(a), sin(a)) * r, vec2(1), vec2(uTile - 1.0)) + vec2(i & 3, i >> 2) * uTile; h += step(q.z * 0.5 + 0.5 - 0.0016, texelFetch(uDepth, ivec2(t), 0).x); } s += g * h / float(taps); w += g; } return s / w; }
// the same without grain: edges between the depth dots are mixed
float lampSoft(vec3 P, vec3 N) { float s = 0.0, w = 0.0;
  for (int i = 0; i < uRays; i++) { float g = max(dot(N, uRayDir[i]), 0.0) + 0.05; vec3 q = (uRayView[i] * vec4(P + N * 0.0008, 1)).xyz; vec2 t = clamp((q.xy * 0.5 + 0.5) * uTile, vec2(2), vec2(uTile - 3.0)) - 0.5, f = fract(t); ivec2 k = ivec2(t) + ivec2(i & 3, i >> 2) * int(uTile); float z = q.z * 0.5 + 0.5 - 0.0016; vec4 h; h.x = step(z, texelFetch(uDepth, k, 0).x); h.y = step(z, texelFetch(uDepth, k + ivec2(1, 0), 0).x); h.z = step(z, texelFetch(uDepth, k + ivec2(0, 1), 0).x); h.w = step(z, texelFetch(uDepth, k + ivec2(1, 1), 0).x); s += g * mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); w += g; } return s / w; }
`

// a point of the head: all shapes already added by the pose step
export const pose = /* glsl */ `
uniform sampler2D uPos; uniform sampler2D uNor;
ivec2 cell(int i) { return ivec2(i & 255, i >> 8); }
`

export const quad = /* glsl */ `out vec2 vUv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`

// ---- 1. pose: rest place, seven shapes, head turn against the neck
export const poseFrag = (shapes: number): string => /* glsl */ `${common}
uniform sampler2DArray uBase; uniform sampler2DArray uShapes; uniform float uW[${shapes}]; uniform mat3 uTurn; uniform vec3 uPivot; uniform vec3 uShift;
layout(location = 0) out vec4 oPos; layout(location = 1) out vec4 oNor;
void main() { ivec2 c = ivec2(gl_FragCoord.xy); vec4 p = texelFetch(uBase, ivec3(c, 0), 0), n = texelFetch(uBase, ivec3(c, 1), 0); vec3 P = p.xyz, N = n.xyz;
  for (int i = 0; i < ${shapes}; i++) { if (uW[i] == 0.0) continue; P += uW[i] * texelFetch(uShapes, ivec3(c, i), 0).xyz; N += uW[i] * texelFetch(uShapes, ivec3(c, i + ${shapes}), 0).xyz; }
  vec3 q = uTurn * (P - uPivot) + uPivot + uShift; P = mix(P, q, p.w); N = normalize(mix(N, uTurn * N, p.w)); oPos = vec4(P, 1); oNor = vec4(N, n.w); }`

// ---- 2. depth from places on the main lamp
export const depthVert = /* glsl */ `${common}${pose}
#ifdef SHELL
in vec3 position; uniform mat4 uRigid;
#endif
uniform mat4 uLampView;
void main() {
#ifdef SHELL
  vec3 P = (uRigid * vec4(position, 1)).xyz;
#else
  vec3 P = texelFetch(uPos, cell(gl_VertexID), 0).xyz;
#endif
  gl_Position = uLampView * vec4(P, 1); }`
export const depthFrag = `precision mediump float; void main() {}`

// ---- 3. light drawn into the unwrapped picture: rgb light, a: how much of the main lamp is seen
export const lightVert = /* glsl */ `${common}${pose}
in vec2 uv; out vec3 vP; out vec3 vN; out vec2 vUv;
void main() { ivec2 c = cell(gl_VertexID); vP = texelFetch(uPos, c, 0).xyz; vN = texelFetch(uNor, c, 0).xyz; vUv = uv; gl_Position = vec4(uv * 2.0 - 1.0, 0, 1); }`
export const lightFrag = /* glsl */ `${common}${lights}
in vec3 vP; in vec3 vN; in vec2 vUv; out vec4 o;
uniform sampler2D uDepth; uniform mat4 uRayView[${RAYS}]; uniform vec3 uRayDir[${RAYS}]; uniform int uRays; uniform float uTile; uniform float uSpan; uniform sampler2D uOcc; uniform sampler2D uShine; uniform float uThrough; uniform mat3 uTurn;
uniform mat4 uRigid; uniform vec4 uRims;
// how much of a lamp of this width a thin bar hides, at this distance from its middle
float bar(float d, float half_, float wide) { return min(1.0, 2.0 * half_ / max(wide, 1e-5)) * (1.0 - smoothstep(max(half_ - wide * 0.5, 0.0), half_ + wide * 0.5, d)); }
// the shadow of the glasses (flat-apparel.ts): two rims, the bridge and the arms; P and L in the frame of the head at rest
float glasses(vec3 P, vec3 L, float spread) { float s = 0.0, t = (uRims.z - P.z) / max(L.z, 1e-3);
  if (L.z > 0.02 && t > 0.0) { vec2 q = P.xy + L.xy * t; float x = abs(q.x); s = bar(abs(length(vec2(x - uRims.x, q.y - uRims.y)) - uRims.w), 0.0014, spread * t); if (x < uRims.x - uRims.w) s = max(s, bar(abs(q.y - uRims.y - 0.006), 0.0013, spread * t)); }
  float out_ = L.x * sign(P.x), arm = 0.0672 + 0.118 * max(uRims.z - 0.0025 - P.z, 0.0); t = (arm - abs(P.x)) / max(out_, 1e-3);
  if (out_ > 0.02 && t > 0.0) { vec3 q = P + L * t; if (q.z < uRims.z && q.z > uRims.z - 0.098) s = max(s, bar(abs(q.y - uRims.y - 0.006 - 0.02 * (uRims.z - q.z)), 0.0016, spread * t)); }
  return s; }
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 through(float mm) { float d = -mm * mm; return vec3(0.233, 0.455, 0.649) * exp(d / 0.0064) + vec3(0.1, 0.336, 0.344) * exp(d / 0.0484) + vec3(0.118, 0.198, 0.0) * exp(d / 0.187) + vec3(0.113, 0.007, 0.007) * exp(d / 0.567) + vec3(0.358, 0.004, 0.0) * exp(d / 1.99) + vec3(0.078, 0.0, 0.0) * exp(d / 7.41); }
void main() {
  vec3 N = normalize(vN); vec4 oc = texture(uOcc, vUv); vec3 bent = uTurn * normalize(oc.xyz * 2.0 - 1.0 + 1e-4); float ao = oc.w, seen = 0.0, sum = 0.0; vec3 back = vec3(0);
  float a0 = noise(gl_FragCoord.xy) * 6.2832;
  for (int i = 0; i < uRays; i++) { float c = dot(N, uRayDir[i]); float wgt = max(c, 0.0) + 0.02; vec3 q = (uRayView[i] * vec4(vP + N * 0.0009, 1)).xyz; vec2 t0 = vec2(i & 3, i >> 2) * uTile; float hit = 0.0, thick = 0.0;
    for (int j = 0; j < 4; j++) { float r = sqrt((float(j) + 0.5) * 0.25), a = a0 + float(j) * 2.39996 + float(i); vec2 s = clamp((q.xy * 0.5 + 0.5) * uTile + vec2(cos(a), sin(a)) * r * 3.0, vec2(1), vec2(uTile - 1.0)) + t0; float z = texelFetch(uDepth, ivec2(s), 0).x; hit += step(q.z * 0.5 + 0.5 - 0.0018, z); thick += max(q.z * 0.5 + 0.5 - z, 0.0); }
    seen += wgt * hit * 0.25; sum += wgt; float t = thick * 0.25 * uSpan * 1000.0; back += through(t * 0.55) * sat(0.3 - c) * smoothstep(0.35, 0.1, c); }
  float under = 0.0; if (uRims.w > 0.0) { mat3 R = mat3(uRigid); vec3 P0 = transpose(R) * (vP - uRigid[3].xyz), to = uLamp[0].at - vP; float d = length(to); seen *= 1.0 - glasses(P0, transpose(R) * to / d, 2.0 * length(uLamp[0].halfW) / d); under = glasses(P0, transpose(R) * normalize(N + bent), 1.0); }
  seen /= sum; back *= uThrough * texture(uShine, vUv).a / float(uRays); // only where the head is thin: ears, wings of the nose
  vec3 E = uLamp[0].col * (areaDiffuse(N, vP, uLamp[0]) * seen + back * 0.35);
  for (int i = 1; i < uLamps; i++) E += uLamp[i].col * areaDiffuse(N, vP, uLamp[i]) * mix(1.0, ao, 0.8) * smoothstep(0.0, 0.42, dot(bent, normalize(uLamp[i].at - vP)) + 0.35 * step(0.0, dot(uTurn[2], uLamp[i].at)));
  // light from the room through the open part of the sky, with the colour that skin throws on skin
  vec3 open = ao / (1.0 - vec3(0.5, 0.27, 0.18) * (1.0 - ao)); E += room(normalize(mix(N, bent, 0.6)), 1.0) * open * (1.0 - 0.7 * under);
  o = vec4(E, 0.1 + 0.9 * seen); }`

// ---- 4. soft copies: one direction, width in mm by the size of one dot on the skin
export const blurFrag = /* glsl */ `${common}
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform sampler2D uStretch; uniform vec2 uDir; uniform float uMm;
const float X[7] = float[7](-2.4, -1.5, -0.7, 0.0, 0.7, 1.5, 2.4); const float G[7] = float[7](0.0561, 0.3247, 0.7827, 1.0, 0.7827, 0.3247, 0.0561);
void main() { vec2 st = texture(uStretch, vUv).xy * 1000.0; vec2 step_ = uDir * uMm / max(st, 60.0); vec4 s = vec4(0); float w = 0.0;
  for (int i = 0; i < 7; i++) { vec4 c = texture(uSrc, vUv + step_ * X[i]); float g = G[i] * (c.a > 0.09 ? 1.0 : 0.0); s += vec4(c.rgb, c.a) * g; w += g; }
  o = w > 0.0 ? s / w : vec4(0); }`
