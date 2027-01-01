// The skin as the eye sees it: fine relief, light from below the skin, two shines.
import { common, lights, pose } from './pass-glsl.ts'
export const skinVert = /* glsl */ `${common}${pose}
in vec2 uv; uniform mat4 uViewProj; uniform highp sampler2DArray uBase; out vec3 vP; out vec3 vN; out vec2 vUv; out float vTint; out float vNeck;
void main() { ivec2 c = cell(gl_VertexID); vP = texelFetch(uPos, c, 0).xyz; vec4 n = texelFetch(uNor, c, 0); vN = n.xyz; vTint = n.w; vUv = uv; vNeck = texelFetch(uBase, ivec3(c, 0), 0).y; gl_Position = uViewProj * vec4(vP, 1); }`
export const skinFrag = /* glsl */ `${common}${lights}
in vec3 vP; in vec3 vN; in vec2 vUv; in float vTint; in float vNeck; out vec4 o; uniform float uNeckEnd;
uniform vec3 uEye; uniform sampler2D uColour; uniform sampler2D uRelief; uniform sampler2D uShine; uniform sampler2D uOcc; uniform sampler2D uL0; uniform sampler2D uL1; uniform sampler2D uL2; uniform sampler2D uL3; uniform vec3 uTintCol; uniform mat3 uTurn;
uniform float uReliefAmt; uniform float uSoft; uniform float uShineAmt; uniform float uFine; uniform float uReliefSize; uniform float uReliefMax; uniform sampler2D uFolds; uniform vec4 uFoldBox; uniform float uFoldMax; uniform float uFold; uniform sampler2D uLidSkin; uniform vec4 uLidBox; uniform vec2 uShut;
void main() {
  if (vNeck < uNeckEnd + 0.012 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > (vNeck - uNeckEnd) / 0.012) discard; // the neck ends dot by dot on the skin of the body
  vec3 N0 = normalize(vN), V = normalize(uEye - vP);
  if (!gl_FrontFacing) { vec3 Z = uTurn * vec3(0, 0, 1); o = vec4(toScreen(vec3(0.030, 0.0085, 0.008) * (room(Z, 1.0) + uLamp[0].col * areaDiffuse(Z, vP, uLamp[0])) * 0.22), 1); return; } // seen through the open mouth: the inside of the cheek
  vec3 px = dFdx(vP), py = dFdy(vP); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  // slope of the relief on the real surface: works at every shape of the face
  vec4 r = texture(uRelief, vUv); vec2 rs = (r.xy * 255.0 - 128.0) / 127.0 * uReliefMax; vec3 fo = vec3(0); if (uFold > 0.01) { vec2 q = (vUv - uFoldBox.xy) / uFoldBox.zw; if (min(q.x, q.y) > 0.0 && max(q.x, q.y) < 1.0) { fo = texture(uFolds, q).rgb; fo = vec3((fo.xy * 255.0 - 128.0) / 127.0 * uFoldMax, fo.z) * uFold; } } vec2 h = (rs + fo.xy) * uReliefSize * 0.001; vec3 r1 = cross(py, N0), r2 = cross(N0, px); float det = dot(px, r1); det = abs(det) < 1e-14 ? 1e-14 : det;
  vec3 gu = (r1 * ux.x + r2 * uy.x) / det, gv = (r1 * ux.y + r2 * uy.y) / det; vec3 g = gu * h.x + gv * h.y; float sl = length(g); g *= uReliefAmt * min(1.0, 0.8 / max(sl * uReliefAmt, 1e-4)); vec3 N = normalize(N0 - g);
  float lost = max(r.z * 9e-4 - dot(rs, rs), 0.0) * pow(uReliefSize * 0.001, 2.0) * 0.5 * (dot(gu, gu) + dot(gv, gv)) * uReliefAmt * uReliefAmt; // slopes that are too small for this distance make the shine wider
  float cav = mix(1.0, r.w * 2.0, min(uReliefAmt, 1.0)) * (1.0 - 0.42 * fo.z);
  vec3 base = texture(uColour, vUv).rgb; { float shut = smoothstep(0.18, 0.75, vUv.x > 0.5 ? uShut.x : uShut.y); vec2 q = (vUv - uLidBox.xy) / uLidBox.zw; if (shut > 0.0 && min(q.x, q.y) > 0.0 && max(q.x, q.y) < 1.0) { vec4 k = texture(uLidSkin, q); base = mix(base, k.rgb, k.a * shut); } } base = mix(base, uTintCol, sat(vTint * 0.78)); vec4 oc = texture(uOcc, vUv), sh = texture(uShine, vUv);
  vec4 l0 = texture(uL0, vUv), l1 = texture(uL1, vUv), l2 = texture(uL2, vUv), l3 = texture(uL3, vUv); float seen = sat((l0.a - 0.1) / 0.9);
  // what the fine relief changes in the light on top of the skin
  vec3 Lk = normalize(uLamp[0].at - vP); float ck = dot(N, Lk) - dot(N0, Lk); vec3 top = max(l0.rgb + uLamp[0].col * seen * ck * 0.30 * smoothstep(-0.15, 0.25, dot(N0, Lk)) + (uSky - uGround) * dot(N - N0, uUp) * 0.35 * oc.w, 0.0);
  vec3 wa = mix(vec3(1), vec3(0.30, 0.62, 0.78), uSoft), wb = vec3(0.24, 0.24, 0.16) * uSoft, wc = vec3(0.26, 0.11, 0.05) * uSoft, wd = 1.0 - wa - wb - wc;
  vec3 E = top * wa + l1.rgb * wb + l2.rgb * wc + l3.rgb * wd; vec3 col = base * E * mix(1.0, cav, 0.55);
  // shine: a wide one of the skin and a narrow one of the oil on it
  float nv = max(dot(N, V), 0.02); vec3 R = reflect(-V, N); vec3 bent = uTurn * normalize(oc.xyz * 2.0 - 1.0 + 1e-4); float occ = sat(oc.w * 1.1) * smoothstep(-0.55, 0.25, dot(R, bent) - (oc.w - 1.0) * 0.6);
  float a1 = mix(0.62, 0.46, sh.y), a2 = mix(0.40, 0.26, sh.y); a1 = min(1.0, pow(pow(a1, 4.0) + 2.0 * lost, 0.25)); a2 = min(1.0, pow(pow(a2, 4.0) + 2.0 * lost, 0.25)); float f0 = 0.028;
  float k2 = 0.10 + 0.22 * sh.y; vec3 S = vec3(0);
#ifdef CHEAP
  // far away and on a phone: one shine, main lamp only
  float am = mix(a1, a2, 0.35); S = seen * areaShine(N, V, vP, am, f0, uLamp[0]); vec2 em = envFactor(am, nv); S += occ * mix(1.0, 0.35, pow(1.0 - nv, 3.0)) * room(R, am) * (f0 * em.x + em.y);
#else
  for (int i = 0; i < uLamps; i++) { float vis = i == 0 ? seen : mix(1.0, oc.w, 0.8) * smoothstep(0.0, 0.42, dot(bent, normalize(uLamp[i].at - vP)) + 0.35 * step(0.0, dot(uTurn[2], uLamp[i].at))); S += vis * mix(areaShine(N, V, vP, a1, f0, uLamp[i]), areaShine(N, V, vP, a2, f0, uLamp[i]), k2); }
  vec2 e1 = envFactor(a1, nv), e2 = envFactor(a2, nv); float graze = mix(1.0, 0.35, pow(1.0 - nv, 3.0)); S += occ * graze * (room(R, a1) * (f0 * e1.x + e1.y) * (1.0 - k2) + room(R, a2) * (f0 * e2.x + e2.y) * k2);
#endif
  float dark = smoothstep(0.10, 0.24, dot(base, vec3(0.3, 0.5, 0.2))); S *= uShineAmt * mix(0.35, 1.0, dark) * mix(0.30, 1.70, sh.x) * cav * cav * (1.0 - 0.85 * sat(vTint * 1.2)); col = col * (1.0 - 0.04 * uShineAmt) + S;
  o = vec4(toScreen(col), 1); }`
