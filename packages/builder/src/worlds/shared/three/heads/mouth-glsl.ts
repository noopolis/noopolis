import { common, lights, pose, seen } from './pass-glsl.ts'
// Teeth and tongue: light only through the gap between the lips.
export const mouthVert = /* glsl */ `${common}${pose}
in vec3 position; in vec3 normal;
in vec3 jaw; uniform float uJaw; uniform ivec2 uLipId; uniform float uTongueFrom; uniform float uTeethZ; out float vTongue; out float vAhead; flat out vec3 vUp; flat out vec3 vLo;
uniform mat4 uRigid; uniform mat4 uViewProj; out vec3 vP; out vec3 vN; out float vZ;
void main() { vec3 p = position;
  p += jaw * uJaw; vTongue = uTongueFrom > 0.0 && float(gl_VertexID) >= uTongueFrom ? 1.0 : 0.0; vAhead = uTongueFrom > 0.0 && vTongue < 0.5 ? position.z - uTeethZ - 0.0775 + 0.0105 * pow(position.x / 0.019, 2.0) : -1.0; vUp = texelFetch(uPos, cell(uLipId.x), 0).xyz; vLo = texelFetch(uPos, cell(uLipId.y), 0).xyz;
  vZ = position.z; vP = (uRigid * vec4(p, 1)).xyz; vN = mat3(uRigid) * normal; gl_Position = uViewProj * vec4(vP, 1); }`
export const mouthFrag = /* glsl */ `${common}${lights}
${seen}
flat in vec3 vUp; flat in vec3 vLo; in float vTongue; in float vAhead; uniform mat4 uRigid;
in vec3 vP; in vec3 vN; in float vZ; out vec4 o; uniform vec3 uEye; uniform vec3 uFront; uniform vec3 uBack; uniform vec2 uDepthZ; uniform float uRough; uniform float uF0; uniform float uDim;
void main() { vec3 N = normalize(vN), V = normalize(uEye - vP); if (dot(N, V) < 0.0) N = -N; vec3 base = uFront;
  float t_ = sat((vZ - uDepthZ.x) / (uDepthZ.y - uDepthZ.x)); base = uF0 >= 0.035 ? mix(uFront, vec3(0.40, 0.125, 0.115), vTongue) : mix(uBack, uFront, t_ * t_); if (uF0 < 0.035) base = mix(base, vec3(0.34, 0.105, 0.10), step(0.5, vTongue)); // the tongue is lighter than the wall behind it
  if (uF0 < 0.035 && vAhead > 0.0) discard; // the wall of the mouth only behind the row of teeth
  if (uF0 >= 0.035) { // teeth: enamel in the light that passes the lips, in the shade of the upper lip, darker to the back
    vec3 Y0 = uRigid[1].xyz, Z0 = uRigid[2].xyz; float open_ = dot(vUp - vLo, Y0), below = dot(vUp - vP, Y0), up_ = smoothstep(-0.0038, 0.0005, open_), lip = mix(0.42, 1.0, smoothstep(-0.0015, 0.0045, below)); float deep = mix(0.10, 1.0, t_ * t_ * (3.0 - 2.0 * t_));
    float s_ = mix(lampSoft(vP, normalize(N + Z0)), 1.0, 0.22); vec3 Ed = room(normalize(N + Z0), 1.0) * 0.80 + uLamp[0].col * areaDiffuse(normalize(N + 0.5 * Z0), vP, uLamp[0]) * s_, warm = vec3(1.0, 0.90, 0.84); for (int i = 1; i < uLamps; i++) Ed += uLamp[i].col * areaDiffuse(N, vP, uLamp[i]) * 0.5;
    vec3 Sh = areaShine(N, V, vP, uRough, uF0, uLamp[0]) * s_ + room(reflect(-V, N), uRough) * (uF0 + 0.03); o = vec4(toScreen((base * Ed * warm + Sh * 0.8) * up_ * lip * deep * uDim), 1); return; }
  // inside of the mouth: light comes only through the gap between the lips
  vec3 Y = uRigid[1].xyz, Z = uRigid[2].xyz, a_ = vUp - vP, b_ = vLo - vP; float za = max(dot(a_, Z), 0.0008), zb = max(dot(b_, Z), 0.0008), ta = atan(dot(a_, Y), za), tb = atan(dot(b_, Y), zb), tn = atan(dot(N, Y), dot(N, Z)), wide = 0.020 / sqrt(0.0004 + za * za);
  float gap = max(0.5 * (sin(clamp(ta - tn, -1.57, 1.57)) - sin(clamp(tb - tn, -1.57, 1.57))), 0.0) * wide; vec3 inside = vec3(1.0, 0.66, 0.58) * 0.26 * smoothstep(0.0, 0.012, dot(vUp - vLo, Y));
  // deeper and higher in the mouth it is darker, the sides of the tongue turn away
  if (uF0 < 0.035) { float down = sat((dot(vUp - vP, Y) - 0.002) / 0.013); inside *= mix(0.22, 1.0, down * down) * mix(1.0, mix(0.2, 2.6, pow(sat(dot(N, normalize(Z + 0.8 * Y))), 1.5)), vTongue); }
  vec3 M_ = reflect(-V, N); float tm = atan(dot(M_, Y), dot(M_, Z)), mir = smoothstep(ta + 0.10, ta - 0.25, tm) * smoothstep(tb - 0.10, tb + 0.25, tm) * step(0.0, dot(M_, Z)) * wide;
  vec3 E = room(Z, 1.0) * (gap + inside), S = room(M_, uRough) * (uF0 + 0.02) * mir; for (int i = 0; i < uLamps; i++) { vec3 l = normalize(uLamp[i].at - vP); float tl = atan(dot(l, Y), max(dot(l, Z), 0.01)), in_ = smoothstep(ta + 0.16, ta - 0.16, tl) * smoothstep(tb - 0.16, tb + 0.16, tl) * wide; E += uLamp[i].col * (areaDiffuse(N, vP, uLamp[i]) * in_ + areaDiffuse(Z, vP, uLamp[i]) * inside * 0.6 * (0.3 + gap)); S += areaShine(N, V, vP, uRough, uF0, uLamp[i]) * in_ * mir; }
  o = vec4(toScreen((base * E + S) * uDim), 1);
}`
