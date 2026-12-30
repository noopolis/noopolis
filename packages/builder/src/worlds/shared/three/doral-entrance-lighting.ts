// Lighting, deep Miami December sky dome, HDR PMREM IBL, soft-edged directional sun shadow map,
// grounded multiply contact shadows, and smooth evening/dusk transitions for the Doral entrance.
import {
  BackSide, BufferGeometry, Camera, Color, CustomBlending, DirectionalLight, DstColorFactor,
  EquirectangularReflectionMapping, Float32BufferAttribute, GLSL3, Group, HemisphereLight, LineBasicMaterial,
  LineSegments, Mesh, PlaneGeometry, PMREMGenerator, PointLight, RawShaderMaterial, Scene,
  SRGBColorSpace, Texture, Vector3, ZeroFactor, type WebGLRenderer,
} from "three";
import { ball } from "./doral-shapes.ts";
import type { AxisView } from "./axis-camera.ts";
import { DORAL_FILM_GLSL, doralNight, EVENING_SKY_GLSL, syncDoralHorizon } from "./doral-film-tone.ts";
import type { SceneLighting } from "./scene-frame.ts";
import {
  DORAL_CONTACT_SHADOWS, DORAL_METRE_SCALE, DORAL_ORIGIN_BUILDER, DORAL_WELCOME_ORIGIN_M,
} from "./doral-entrance-placements.ts";

/** Builds a real world-space Camera whose projectionMatrix * matrixWorldInverse equals AxisCamera pixel-for-pixel,
 *  so PBR specular reflections, clearcoat, IBL, shadows, and sky dome rays have the exact world eye position. */
export function syncPbrCamera(cam: Camera, view: AxisView, reach: number, eyeOut: Vector3): void {
  const { right: r, down: d, front: f, w, h } = view;
  const p = cam.projectionMatrix;
  if (view.perspective) {
    const { eye, focal, near, far } = view.perspective;
    const ex = eye[0] ?? 0, ey = eye[1] ?? 0, ez = eye[2] ?? 0;
    eyeOut.set(ex, ey, ez);
    cam.position.copy(eyeOut);
    cam.matrixWorld.set(r[0], -d[0], f[0], ex, r[1], -d[1], f[1], ey, r[2], -d[2], f[2], ez, 0, 0, 0, 1);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    p.set((2 * focal) / w, 0, 0, 0, 0, (2 * focal) / h, 0, 0, 0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near), 0, 0, -1, 0);
  } else {
    const { scale, ox, oy } = view;
    eyeOut.set(f[0] * reach, f[1] * reach, f[2] * reach);
    cam.position.copy(eyeOut);
    cam.matrixWorld.set(r[0], -d[0], f[0], eyeOut.x, r[1], -d[1], f[1], eyeOut.y, r[2], -d[2], f[2], eyeOut.z, 0, 0, 0, 1);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    p.set((2 * scale) / w, 0, 0, (2 * ox) / w - 1, 0, (2 * scale) / h, 0, 1 - (2 * oy) / h, 0, 0, -1 / reach, -1, 0, 0, 0, 1);
  }
  cam.projectionMatrixInverse.copy(p).invert();
}

// Default Miami Dec 14 10:15 EST sun vector (glTF +X East, +Y Up, +Z South).
const DEFAULT_SUN = new Vector3(0.4628, 0.5439, 0.6999).normalize();

const SKY_VERT = `precision highp float;
in vec3 position;
in vec2 uv;
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
out vec2 vUv;
out vec3 vDir;
void main() {
  vUv = uv;
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = `precision highp float;
in vec2 vUv;
in vec3 vDir;
uniform sampler2D uSkyTex;
uniform float uHasTex;
uniform float uNight;
uniform float uLightEve;
uniform float uRain;
uniform float uOpacity;
uniform vec3 uSunDir;
out vec4 fragColor;
${DORAL_FILM_GLSL}
float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x),
             mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float sFbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * sNoise(p); p *= 2.07; a *= 0.5; }
  return v;
}
${EVENING_SKY_GLSL}
void main() {
  vec3 dir = normalize(vDir);
  float elev = clamp(dir.y, 0.0, 1.0);
  // Bright sunlit Miami December sky matching the photo (#2b5fab zenith, #679fd4 lower, pale coastal haze).
  vec3 dayZenith = vec3(0.16, 0.43, 0.86);
  vec3 dayMid = vec3(0.40, 0.70, 0.96);
  vec3 dayHaze = vec3(0.86, 0.92, 0.97);
  vec3 daySky = mix(dayHaze, dayMid, smoothstep(0.0, 0.19, elev));
  daySky = mix(daySky, dayZenith, smoothstep(0.16, 0.72, elev));
  if (uHasTex > 0.5) {
    vec3 hdr = texture(uSkyTex, vUv).rgb;
    // Lift cloudy HDRI into bright clear Miami daylight so clouds stay luminous white-cream against vivid blue sky.
    vec3 lifted = clamp(pow(max(hdr, vec3(0.0)), vec3(0.76)) * vec3(1.16, 1.20, 1.28), 0.0, 1.0);
    daySky = mix(daySky, lifted, 0.46);
  }
  // Thin translucent high-altitude cirrus & bright sunlit coastal cumulus wisps.
  vec2 cloudUv = dir.xz / (elev + 0.18) * vec2(0.68, 1.32) + vec2(1.4, 0.8);
  float wisp = sFbm(cloudUv * 1.45) * 0.62 + sFbm(cloudUv * 3.1 + 4.1) * 0.38;
  float cloudMask = smoothstep(0.46, 0.75, wisp) * smoothstep(0.04, 0.17, elev) * (1.0 - smoothstep(0.58, 0.92, elev));
  vec3 cloudCol = mix(vec3(0.92, 0.95, 0.98), vec3(1.0, 0.99, 0.96), smoothstep(0.50, 0.78, wisp));
  daySky = mix(daySky, cloudCol, cloudMask * 0.66);
  // Pale humid Miami horizon mist blending smoothly behind rooftops and distant treeline.
  float lowHaze = pow(1.0 - smoothstep(0.0, 0.20, elev), 2.0);
  daySky = mix(daySky, vec3(0.88, 0.93, 0.97), lowHaze * 0.74);
  daySky = mix(daySky, eveningSky(dir, elev, wisp), clamp(uLightEve, 0.0, 1.0));
  // Overcast rain cloud deck when Miami rain is active.
  vec3 rainDeck = mix(vec3(0.46, 0.50, 0.56), vec3(0.26, 0.31, 0.38), smoothstep(0.0, 0.55, elev));
  daySky = mix(daySky, rainDeck, clamp(uRain * 0.88, 0.0, 0.90));
  // Subtle warm solar scattering halo (suppressed in rain & light-evening overcast).
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  daySky += vec3(1.0, 0.94, 0.80) * pow(sunDot, 20.0) * 0.22 * (1.0 - uNight) * (1.0 - uRain * 0.85) * (1.0 - uLightEve * 0.8);
  // Warm twilight / evening indigo transition when timeline enters dusk or night.
  vec3 duskHorizon = vec3(0.46, 0.25, 0.22);
  vec3 duskZenith = vec3(0.03, 0.06, 0.16);
  vec3 nightSky = mix(mix(duskHorizon, vec3(0.125, 0.115, 0.135), smoothstep(0.4, 1.0, uNight)), duskZenith, smoothstep(0.0, 0.55, elev));
  vec3 col = mix(daySky, nightSky, uNight * (1.0 - uLightEve * 0.88));
  fragColor = vec4(doralFilmInput(clamp(col, 0.0, 1.0)), uOpacity);
}`;

const CONTACT_VERT = `precision highp float;
in vec3 position;
in vec2 uv;
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const CONTACT_FRAG = `precision highp float;
in vec2 vUv;
uniform float uOpacity;
uniform float uSoftness;
uniform float uIsRect;
uniform float uDayFactor;
out vec4 fragColor;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float dist = uIsRect > 0.5 ? max(abs(p.x), abs(p.y)) : length(p);
  float edge = 1.0 - smoothstep(max(0.04, 1.0 - uSoftness), 1.0, dist);
  float core = 1.0 - smoothstep(0.0, 0.72, dist);
  float occ = clamp((edge * 0.74 + core * 0.26) * uOpacity * uDayFactor, 0.0, 0.92);
  // Warm dark umber architectural occlusion matching the photo under-canopy shade.
  vec3 mult = mix(vec3(1.0), vec3(0.09, 0.065, 0.05), occ);
  fragColor = vec4(mult, 1.0);
}`;

export class DoralLightingRig {
  readonly sun = new DirectionalLight(0xffebc4, 7.2);
  readonly hemi = new HemisphereLight(0x6da2e4, 0x8a6946, 0.09);
  readonly skyScene = new Scene();
  readonly skyDome: Mesh;
  readonly skyMat: RawShaderMaterial;
  readonly contactGroup = new Group();
  readonly eveningLights: PointLight[] = [];
  readonly sunDirUniform = { value: DEFAULT_SUN.clone() };
  readonly sunStrengthUniform = { value: 1.0 };

  private readonly contactDayUniform = { value: 1.0 };
  private readonly contactMats: RawShaderMaterial[] = [];
  private readonly contactGeo = new PlaneGeometry(2, 2);
  // Radius 42 stays well inside perspective far plane so the cloudy Miami sky dome never clips.
  private readonly skyGeo = ball(42, 40, 24);
  private readonly rainGeo = new BufferGeometry();
  private readonly rainMat = new LineBasicMaterial({ color: 0xdbe8f5, transparent: true, opacity: 0.68, depthWrite: false });
  private readonly rainLines: LineSegments;
  private envRT: { texture: Texture; dispose(): void } | null = null;
  private skyTex: Texture | null = null;

  constructor(isPhone: boolean) {
    // Tight entrance shadow frustum (~48 m radius centered between Lion Fountain & Porte-Cochere) -> ~4.6 cm texels!
    const mapSize = isPhone ? 1024 : 2048;
    const span = 48 * DORAL_METRE_SCALE;
    const targetX = DORAL_ORIGIN_BUILDER[0] - 10 * DORAL_METRE_SCALE;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mapSize, mapSize);
    this.sun.shadow.camera.left = -span;
    this.sun.shadow.camera.right = span;
    this.sun.shadow.camera.top = span;
    this.sun.shadow.camera.bottom = -span;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 200 * DORAL_METRE_SCALE;
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.00018;
    this.sun.shadow.normalBias = 0.012;
    this.sun.shadow.radius = isPhone ? 1.8 : 2.2;
    this.sun.target.position.set(targetX, DORAL_ORIGIN_BUILDER[1], DORAL_ORIGIN_BUILDER[2]);
    this.sun.target.updateMatrixWorld();

    this.skyMat = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      uniforms: {
        uSkyTex: { value: null as Texture | null },
        uHasTex: { value: 0 },
        uNight: { value: 0 }, uDoralNight: doralNight, uLightEve: { value: 0 },
        uRain: { value: 0 },
        uOpacity: { value: 1 },
        uSunDir: this.sunDirUniform,
      },
    });
    this.skyDome = new Mesh(this.skyGeo, this.skyMat);
    this.skyDome.frustumCulled = false;
    // Align partly-cloudy band of kloofendal_38d_partly_cloudy_puresky directly behind the western clubhouse facade.
    this.skyDome.rotation.y = (235 * Math.PI) / 180;
    this.skyScene.add(this.skyDome);

    // Grounded multiply contact shadows (glTF metre coordinates cleanly above brick paver surface).
    this.contactGeo.rotateX(-Math.PI / 2);
    for (const spec of DORAL_CONTACT_SHADOWS) {
      const mat = new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: CONTACT_VERT,
        fragmentShader: CONTACT_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: CustomBlending,
        blendSrc: DstColorFactor,
        blendDst: ZeroFactor,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
        uniforms: {
          uOpacity: { value: spec.opacity },
          uSoftness: { value: spec.softness },
          uIsRect: { value: spec.shape === "rect" ? 1 : 0 },
          uDayFactor: this.contactDayUniform,
        },
      });
      this.contactMats.push(mat);
      const quad = new Mesh(this.contactGeo, mat);
      quad.position.set(spec.x, spec.y ?? 0.055, spec.z);
      quad.rotation.y = spec.rotY;
      quad.scale.set(spec.rx, 1, spec.rz);
      quad.renderOrder = 2;
      this.contactGroup.add(quad);
    }

    // Lightweight 3D falling rain curtain dense ahead of camera eye (clearly visible even at 88mm telephoto, <0.1ms GPU).
    const drops = isPhone ? 280 : 900;
    const pts = new Float32Array(drops * 6);
    for (let i = 0; i < drops; i++) {
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const s2 = Math.sin(i * 78.233) * 43758.5453;
      const s3 = Math.sin(i * 39.346) * 43758.5453;
      const rx = ((s1 - Math.floor(s1)) - 0.5) * 4.8;
      const ry = ((s2 - Math.floor(s2)) - 0.42) * 3.8;
      const rz = ((s3 - Math.floor(s3)) - 0.5) * 4.8;
      const k = i * 6;
      pts[k] = rx; pts[k + 1] = ry; pts[k + 2] = rz;
      pts[k + 3] = rx - 0.05; pts[k + 4] = ry - 0.34; pts[k + 5] = rz - 0.02;
    }
    this.rainGeo.setAttribute("position", new Float32BufferAttribute(pts, 3));
    this.rainLines = new LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;

    // Warm architectural evening/night uplights (Entrance porte-cochere warm hospitality glow/fountain/clubhouse + Welcome Spot).
    const lampSpots: readonly (readonly [number, number, number, number, number])[] = [
      [-14.5, 3.6, 0.0, 0xffb858, 28],
      [-23.5, 4.0, 2.0, 0xffc66e, 28],
      [0.0, 2.8, 0.0, 0xffcc7c, 18],
      [DORAL_WELCOME_ORIGIN_M[0], 3.7, DORAL_WELCOME_ORIGIN_M[2] - 10.5, 0xffd490, 22],
      [DORAL_WELCOME_ORIGIN_M[0] - 1.7, 2.1, DORAL_WELCOME_ORIGIN_M[2] - 2.2, 0xffe4ad, 16],
    ];
    for (const [x, y, z, hex, dist] of lampSpots) {
      const pt = new PointLight(hex, 0, dist * DORAL_METRE_SCALE, 1.6);
      pt.position.set(
        DORAL_ORIGIN_BUILDER[0] + x * DORAL_METRE_SCALE,
        DORAL_ORIGIN_BUILDER[1] + y * DORAL_METRE_SCALE,
        DORAL_ORIGIN_BUILDER[2] + z * DORAL_METRE_SCALE,
      );
      this.eveningLights.push(pt);
    }
  }

  attachTo(scene: Scene, rootMetres: Group): void {
    scene.add(this.hemi, this.sun, this.sun.target, this.rainLines);
    for (const pt of this.eveningLights) scene.add(pt);
    rootMetres.add(this.contactGroup);
  }

  setSkyDomeTexture(tex: Texture): void {
    this.skyTex?.dispose();
    tex.colorSpace = SRGBColorSpace;
    this.skyTex = tex;
    this.skyMat.uniforms["uSkyTex"]!.value = tex;
    this.skyMat.uniforms["uHasTex"]!.value = 1;
  }

  setIblTexture(renderer: WebGLRenderer, scene: Scene, equirect: Texture): void {
    equirect.mapping = EquirectangularReflectionMapping;
    const pmrem = new PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromEquirectangular(equirect);
    pmrem.dispose();
    equirect.dispose();
    this.envRT?.dispose();
    this.envRT = rt;
    scene.environment = rt.texture;
  }

  /** Syncs sun vector, shadow focus (Entrance or Welcome Spot), sky dome, rain curtain, and warm night lights. */
  sync(
    lighting: SceneLighting,
    eyeWorld: Vector3,
    isPerspective: boolean,
    emissives: readonly { mat: { emissiveIntensity: number }; base: number }[],
    wet = 0,
    clockSec = 0,
  ): void {
    const glow = Math.max(0, Math.min(1, lighting.glow));
    const rain = Math.max(0, Math.min(1, wet));
    const sunDir = lighting.sun?.direction;
    if (sunDir && sunDir[1] > 0.04) {
      this.sunDirUniform.value.set(sunDir[0], sunDir[1], sunDir[2]).normalize();
    } else {
      this.sunDirUniform.value.copy(DEFAULT_SUN);
    }

    const d = this.sunDirUniform.value;
    const sunDist = 90 * DORAL_METRE_SCALE;
    const wx = DORAL_ORIGIN_BUILDER[0] + DORAL_WELCOME_ORIGIN_M[0] * DORAL_METRE_SCALE;
    const wz = DORAL_ORIGIN_BUILDER[2] + (DORAL_WELCOME_ORIGIN_M[2] - 4) * DORAL_METRE_SCALE;
    const nearWelcome = Math.hypot(eyeWorld.x - wx, eyeWorld.z - wz) < 28;
    const tx = nearWelcome ? wx : DORAL_ORIGIN_BUILDER[0] - 10 * DORAL_METRE_SCALE;
    const tz = nearWelcome ? wz : DORAL_ORIGIN_BUILDER[2];
    this.sun.target.position.set(tx, DORAL_ORIGIN_BUILDER[1], tz);
    this.sun.target.updateMatrixWorld();
    this.sun.position.set(tx + d.x * sunDist, DORAL_ORIGIN_BUILDER[1] + d.y * sunDist, tz + d.z * sunDist);

    const sunElev = Math.max(0, d.y);
    const golden = lighting.sun?.golden ?? 0;
    // Light-evening pre-sunset hour (~16:45-17:25 EST): rose sky, soft diffused daylight, porch lamps ON!
    const lightEve = Math.max(0, Math.min(1, (golden - 0.15) / 0.35)) * Math.max(0, Math.min(1, (0.58 - glow) / 0.26));
    const dayAmount = Math.max(lightEve * 0.82, Math.max(0, Math.min(1, (1 - glow * 1.15) * Math.min(1, sunElev / 0.25))));
    const rainDim = 1 - rain * 0.72;
    const warmGolden = Math.min(1, golden + glow * 0.6) * (1 - lightEve * 0.82);

    // Warm crisp Miami morning sun; soft diffused overcast evening light WITHOUT hard shadows for lightEve (17:00 EST approach view)!
    const sunCol = new Color(0xffe4b2).lerp(new Color(0xff923d), warmGolden * 0.72).lerp(new Color(0xf4f0e8), lightEve * 0.92).lerp(new Color(0xbcc9d8), rain * 0.65);
    this.sun.color.copy(sunCol);
    this.sun.intensity = (nearWelcome ? 6.4 : lightEve > 0.3 ? 1.15 : 10.6) * dayAmount * rainDim;
    this.sun.castShadow = dayAmount * rainDim > 0.12 && lightEve < 0.35;
    this.sunStrengthUniform.value = dayAmount * (1 - rain * 0.55) * (1 - lightEve * 0.72);
    if (lightEve > 0.3) {
      this.sun.position.set(tx - 0.55 * sunDist, DORAL_ORIGIN_BUILDER[1] + 0.52 * sunDist, tz - 0.35 * sunDist);
      this.sunDirUniform.value.set(-0.55, 0.52, -0.35).normalize();
    }

    // Sky fill + neutral ground shade bounce (soft diffused sky fill in lightEve with zero hard shadows on the drive!).
    this.hemi.intensity = (0.032 + (nearWelcome ? 0.045 : 0) + 0.62 * lightEve + 0.14 * rain) * dayAmount + 0.06 * (1 - dayAmount);
    this.hemi.color.setHex(0x6da2e4).lerp(new Color(0xf4efea), lightEve * 0.96).lerp(new Color(0x7c8ea0), rain * 0.8).lerp(new Color(0x182648), glow * (1 - lightEve));
    this.hemi.groundColor.setHex(nearWelcome ? 0xa05a52 : 0x9e7548).lerp(new Color(0x6c675d), lightEve * 0.90).lerp(new Color(0x454a50), rain * 0.7).lerp(new Color(0x201812), glow * (1 - lightEve));

    this.contactDayUniform.value = 0.30 + 0.70 * dayAmount * (1 - rain * 0.4) * (1 - lightEve * 0.55);
    this.skyDome.position.copy(eyeWorld);
    this.skyDome.scale.setScalar(1);
    this.skyDome.visible = isPerspective;
    doralNight.value = this.skyMat.uniforms["uNight"]!.value = glow;
    syncDoralHorizon(glow, this.skyMat.uniforms["uLightEve"]!.value = Math.min(1, lightEve * 1.3), rain);
    this.skyMat.uniforms["uRain"]!.value = rain;
    this.skyMat.uniforms["uOpacity"]!.value = isPerspective ? 1.0 : 0.0;

    this.rainLines.visible = isPerspective && rain > 0.15;
    if (this.rainLines.visible) {
      const dropY = (clockSec * 10.5) % 1.4;
      this.rainLines.position.set(eyeWorld.x + (nearWelcome ? 0 : -3.4), eyeWorld.y - dropY + 0.7, eyeWorld.z + (nearWelcome ? -3.4 : 0));
      this.rainMat.opacity = Math.min(0.78, rain * 0.74);
    }

    // Warm porch ceiling downlights & uplights ramp on cleanly in light-evening, dusk/night, or rain.
    const lampPower = Math.max(Math.max(0, (glow - 0.12) / 0.88), lightEve * 0.88, rain * 0.25);
    for (const pt of this.eveningLights) pt.intensity = lampPower * (nearWelcome ? 0.42 : 0.58);
    for (const item of emissives) item.mat.emissiveIntensity = item.base * (0.18 + 1.35 * lampPower);
  }

  dispose(): void {
    this.envRT?.dispose();
    this.skyTex?.dispose();
    this.skyGeo.dispose();
    this.skyMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.contactGeo.dispose();
    for (const mat of this.contactMats) mat.dispose();
    this.sun.dispose();
    this.hemi.dispose();
    for (const pt of this.eveningLights) pt.dispose();
  }
}
