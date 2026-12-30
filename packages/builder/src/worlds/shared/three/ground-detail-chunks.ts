// GLSL3 helper chunk for the detailed look's ground surfaces: observer-gated cobble, paver, cut-stone,
// asphalt and organic grass surface depth (tangent-space normal perturbation, cavity occlusion, tonal variation
// and subtle sun/lamp grazing sheen). Plain strings: no three.js import.

/** Writes a pattern size: the detailed ground may take a small one (SMALL_BRICK below), every other ground the usual one. */
export const brickSize = (detailed: boolean) => (small: string, usual: string): string => detailed ? `BRICK(${small},${usual})` : usual;

export const groundDetailChunk = `
// 20 x 10 cm Dutch bricks where the material defines SMALL_BRICK; every other city compiles its usual sizes.
#ifdef SMALL_BRICK
#define BRICK(small,usual) small
#else
#define BRICK(small,usual) usual
#endif
// Every street brick has its own tone, and one in six came much darker out of the kiln.
#ifdef SMALL_BRICK
#define DARK_BRICKS if(code>6.5&&code<7.5){float kiln=hash(herring(vec2(u.x+u.y,u.y-u.x)*.7071,.0417).xy*1.7+3.);c*=1.+(.3*(kiln-.5)-.24*step(kiln,.16))*sharp(.0417,px);}
// A joint in the shade stays a joint and never turns into a black line.
#define JOINT_FLOOR if(code>6.5&&code<12.5)c=max(c,streetColour(albedo,code)*.7);
#else
#define DARK_BRICKS
#define JOINT_FLOOR
#endif
// The canal streets as the photos show them: warm grey brown bricks, dark grey quay paving, bare earth round the trees.
vec3 streetColour(vec3 c,float code){
#ifdef SMALL_BRICK
  vec3 grey=vec3(dot(c,vec3(.299,.587,.114)));
  if(code>6.5&&code<7.5)return mix(grey,c,.2)*vec3(.80,.78,.765);
  if(code>7.5&&code<8.5)return c*1.4;
  if(code>9.5&&code<10.5)return mix(grey,c,.35)*.48;
  if(code>10.5&&code<12.5)return mix(grey,c,.5)*(code<11.5?.74:.42);
  if(code>14.5&&code<15.5)return vec3(.17,.155,.13);
#endif
  return c;
}
// In summer photos a lawn in the sun is about nine tenths as light as the road beside it, and not a pure green.
vec3 lawnLight(float ancient){return ancient<.5?vec3(.64,.55,.68):vec3(1.);}
uniform float detailAmount;
uniform highp sampler2DArray detailAlb;
uniform highp sampler2DArray detailNrm;
uniform vec3 viewFront;
uniform highp vec4 viewEye;

// Soft footprint-filtered street-lamp glow for high aerial night views of modern cities (Detailed look only).
// Integrates nearby baked street lamps across the large aerial pixel footprint so main streets glow softly instead of aliasing away.
vec3 aerialStreetGlow(highp vec2 p, float px, float code) {
  if (viewEye.w > 0.5 || nightGlow <= 0.01 || lightOn <= 0.0 || lightRise > 0.0 || code == 1.0) return vec3(0.0);
  float aerial = smoothstep(1.2, 4.5, px) * nightGlow;
  if (aerial <= 0.001) return vec3(0.0);
  highp vec2 uv0 = (p - lightFrame.xy) * lightFrame.zw;
  if (uv0.x < 0.0 || uv0.y < 0.0 || uv0.x > 1.0 || uv0.y > 1.0) return vec3(0.0);
  float r = clamp(px * 0.55, 2.0, 6.5), d = r * 0.7071;
  highp vec2 du = vec2(r * lightFrame.z, 0.0), dv = vec2(0.0, r * lightFrame.w);
  highp vec2 d1 = vec2(d * lightFrame.z, d * lightFrame.w), d2 = vec2(d * lightFrame.z, -d * lightFrame.w);
  highp vec4 s0 = texture(lightMap, uv0);
  highp vec4 s1 = texture(lightMap, clamp(uv0 + du, 0.0, 1.0)) + texture(lightMap, clamp(uv0 - du, 0.0, 1.0));
  highp vec4 s2 = texture(lightMap, clamp(uv0 + dv, 0.0, 1.0)) + texture(lightMap, clamp(uv0 - dv, 0.0, 1.0));
  highp vec4 s3 = texture(lightMap, clamp(uv0 + d1, 0.0, 1.0)) + texture(lightMap, clamp(uv0 - d1, 0.0, 1.0));
  highp vec4 s4 = texture(lightMap, clamp(uv0 + d2, 0.0, 1.0)) + texture(lightMap, clamp(uv0 - d2, 0.0, 1.0));
  highp vec2 avg = (s0.rg * 2.0 + s1.rg + s2.rg + s3.rg + s4.rg) * 0.1;
  float lamp = avg.x + avg.y * 0.6;
  if (lamp <= 0.005) return vec3(0.0);
  float road = (code >= 5.5 && code <= 14.5) ? 1.0 : (code >= 1.5 && code <= 4.5) ? 0.18 : 0.45;
  float soft = lamp / (0.28 + lamp);
  return vec3(1.0, 0.68, 0.30) * soft * aerial * road * 0.68;
}

// Enriches ground albedo and returns a perturbed world-space normal and surface roughness near the camera.
vec3 sampleGroundSurface(
  vec3 baseColor, float code, vec2 u, vec2 grain, float obs,
  out vec3 outN, out float outRough
) {
  outN = vec3(0.0, 1.0, 0.0);
  outRough = 0.85;
  obs *= detailAmount;
  if (obs <= 0.001 || (code > 0.5 && code < 1.5) || (code > 15.5 && code < 17.5)) return baseColor;
  float layer = -1.0;
  float tile = 1.6;
  float bump = 0.45;
  float albWeight = 0.45;
  if (code > 22.5) {
    layer = 1.0; tile = 1.85; bump = 0.28; albWeight = 0.22;
  } else if (code > 19.5) {
    layer = 3.0; tile = 1.1; bump = 0.39; albWeight = 0.42;
  } else if (code > 18.5 && code < 19.5) {
    layer = 1.0; tile = 1.75; bump = 0.34; albWeight = 0.24;
  } else if (code > 17.5 && code < 18.5) {
    layer = 0.0; tile = 1.35; bump = 0.48; albWeight = 0.28;
  } else if (code > 5.5 && code < 6.5) {
    layer = 0.0; tile = BRICK(0.65, 1.25); bump = BRICK(0.56, 0.62); albWeight = BRICK(0.46, 0.52);
#ifdef SMALL_BRICK
  } else if (code > 9.5 && code < 10.5) {
    layer = 3.0; tile = 1.10; bump = 0.20; albWeight = 0.30;
#endif
  } else if ((code > 6.5 && code < 7.5) || (code > 9.5 && code < 10.5) || (code > 13.5 && code < 14.5)) {
    layer = 4.0; tile = BRICK(0.68, 1.35); bump = BRICK(0.44, 0.48); albWeight = BRICK(0.38, 0.44);
  } else if (code > 10.5 && code < 12.5) {
    layer = 1.0; tile = BRICK(1.15, 1.65); bump = BRICK(0.40, 0.44); albWeight = BRICK(0.34, 0.40);
  } else if (code > 7.5 && code < 9.5) {
    layer = 3.0; tile = 2.40; bump = 0.24; albWeight = 0.26;
  } else if (code > 1.5 && code < 4.5) {
    layer = 5.0; tile = 2.20; bump = 0.40; albWeight = 0.42;
  } else if (code > 4.5 && code < 5.5) {
    layer = 3.0; tile = 1.40; bump = 0.36; albWeight = 0.34;
  }
  if (layer < -0.5) return baseColor;
  vec2 uv = u / tile;
  vec3 modAlb = texture(detailAlb, vec3(uv, layer)).rgb * 2.0;
  vec4 nrm = texture(detailNrm, vec3(uv, layer));
  vec2 nxy = (nrm.xy * 2.0 - 1.0) * bump * obs;
  // Rotate local laying-frame normal back to world XZ.
  vec2 wxz = vec2(nxy.x * grain.x - nxy.y * grain.y, nxy.x * grain.y + nxy.y * grain.x);
  outN = normalize(vec3(wxz.x, 1.0, wxz.y));
  outRough = mix(outRough, nrm.z, detailAmount);
  float cavity = mix(1.0, nrm.w, 0.50 * obs);
  return baseColor * mix(vec3(1.0), modAlb, albWeight * obs) * cavity;
}

vec3 groundSheen(vec3 N, float rough, float shadowVis, vec2 lamp, float obs) {
  if (obs <= 0.001) return vec3(0.0);
  vec3 spec = vec3(0.0);
  float gloss = clamp(1.0 - rough, 0.0, 1.0);
  if (sunShadowParams.x >= -0.5 && sunDir.y > 0.02 && shadowVis > 0.05) {
    vec3 H = normalize(viewFront + sunDir);
    float ndh = max(dot(N, H), 0.0);
    float p = mix(6.0, 26.0, gloss);
    spec += sunColor * pow(ndh, p) * (0.06 + 0.16 * gloss) * shadowVis * (1.0 - nightGlow);
  }
  if (nightGlow > 0.02 && (lamp.x + lamp.y) > 0.02) {
    vec3 H = normalize(viewFront + vec3(0.0, 1.0, 0.0));
    float ndh = max(dot(N, H), 0.0);
    spec += lampLight(lamp) * pow(ndh, 10.0) * (0.08 + 0.18 * gloss) * nightGlow;
  }
  return spec * obs;
}
`;
