// The public air picture on the ground of Doral: the resort in full size, 1.4 km around it coarser and 4.5 km coarser again.
// Alpha 128 marks water, drawn here as water. Each picture fades out at its own edge, the widest one into the haze.
import {
  CircleGeometry, DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, TextureLoader, type Texture,
} from "three";
import { limitPicture } from "./doral-textures.ts";
import { STONE_JOINTS } from "./doral-arrival-shaders.ts";
import { poolGeometry } from "./doral-pool.ts";
import { flatRing } from "./doral-shapes.ts";
import { CITY_UNIT } from "@noopolis/model";
import type { AxisView } from "./axis-camera.ts";
import { AX0, AX1, AZ0, AZ1, GROUND_Y } from "./doral-aerial-geo.ts";

export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];
/** Same centre and half widths as scripts/build-doral-aerial-wide.py. */
const FAR = 950, CX = -158, CZ = 46;
const around = (half: number): Rect => [CX - half, CZ - half, CX + half, CZ + half];
/** File, ground rectangle, height over the street in units, share of the width over which the edge fades. */
const PICTURES: readonly (readonly [file: string, rect: Rect, lift: number, edge: number])[] = [
  ["doral-aerial-far.webp", around(FAR), 0.028, 0.10],
  ["doral-aerial-mid.webp", around(300), 0.032, 0.06],
  ["doral-aerial-ground.webp", [AX0, AZ0, AX1, AZ1], 0.036, 0.03],
];

/** Water with small waves: the picture's own water colour, the sky at flat angles and sun sparks. */
function withWater(mat: MeshBasicMaterial, edge: number, span: number, clock?: { value: number }): MeshBasicMaterial {
  const display = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    display(shader, renderer);
    if (clock) {
      shader.uniforms["uPoolClock"] = clock;
      shader.vertexShader = "attribute float basin; varying float vBasin;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvBasin = basin;");
      shader.fragmentShader = "varying float vBasin; uniform float uPoolClock;\n" + shader.fragmentShader;
    }
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGround;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vGround;
      float waveHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float waveNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(waveHash(i), waveHash(i + vec2(1.0, 0.0)), f.x), mix(waveHash(i + vec2(0.0, 1.0)), waveHash(i + vec2(1.0, 1.0)), f.x), f.y);
      }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 seen = (vGround - cameraPosition) * ${CITY_UNIT.toFixed(1)};
        float away = length(seen), water = ${clock ? "step(1.5, vBasin)" : "smoothstep(0.90, 0.62, diffuseColor.a)"};
        ${clock ? `vec2 slabAt = (vGround.xz - vec2(-151.5, -13.5)) * 4.0;
        ${STONE_JOINTS}
        float mineral = waveNoise(slabAt * 4.3) - 0.5;
        float stain = smoothstep(0.70, 0.95, waveNoise(slabAt * 0.46) + 0.12 * mineral);
        vec3 stone = vec3(0.655, 0.62, 0.552) * slab * (1.0 + 0.044 * mineral - 0.12 * stain);
        diffuseColor.rgb = diffuse * (vBasin > 0.5 ? vec3(0.64, 0.59, 0.49) : stone);` : ""}
        if (water > 0.004) {
          vec2 m = vGround.xz * ${CITY_UNIT.toFixed(1)}${clock ? " + vec2(0.13, -0.07) * uPoolClock" : ""};
          float small = smoothstep(420.0, 90.0, away), wide = smoothstep(2600.0, 500.0, away);
          vec2 slope = 0.055 * small * (vec2(waveNoise(m * vec2(1.7, 0.9)), waveNoise(m.yx * vec2(1.5, 0.8) + 37.0)) - 0.5)
            + 0.045 * wide * (vec2(waveNoise(m * vec2(0.22, 0.09)), waveNoise(m.yx * vec2(0.20, 0.08) + 11.0)) - 0.5);
          vec3 n = normalize(vec3(slope.x, 1.0, slope.y)), look = seen / away, up = reflect(look, n);
          float bounce = 0.03 + 0.97 * pow(1.0 - clamp(dot(-look, n), 0.0, 1.0), 4.0);
          vec3 sky = mix(vec3(0.42, 0.53, 0.63), vec3(0.14, 0.30, 0.58), smoothstep(0.0, 0.45, up.y));
          // In the evening it mirrors the rose horizon and the lilac above it.
          sky = mix(sky, mix(uHaze * 0.85, vec3(0.34, 0.40, 0.56), smoothstep(0.0, 0.45, up.y)), clamp((uHaze.r - uHaze.b) * 3.0, 0.0, 1.0));
          vec3 deep = texture2D(map, vMapUv, 3.0).rgb * 1.15 + vec3(0.004, 0.012, 0.014);
          ${clock ? "deep = vec3(0.012, 0.50, 0.60) * (0.91 + 0.22 * waveNoise(m * 1.7));" : ""}
          float spark = pow(max(dot(up, normalize(vec3(0.68, 0.66, 0.32))), 0.0), 260.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuse * deep, diffuse * sky, min(bounce * 1.1, 0.72)) + diffuse * spark * 0.8, water);
        }
        // One sample of the picture is 0.7 m wide: near the eye it gets its edges back and grass, asphalt and paths their own grain.
        float close = ${clock ? "0.0" : "1.0"} * smoothstep(420.0, 60.0, away) * (1.0 - water);
        if (close > 0.01) {
          vec2 m = vGround.xz * ${CITY_UNIT.toFixed(1)}, step2 = fwidth(m);
          float wide2 = max(step2.x, step2.y);
          // Leaves and blades fray the edges that the picture shows as blur.
          vec2 fray = vec2(waveNoise(m * 2.3), waveNoise(m.yx * 2.1 + 17.0)) + 0.6 * vec2(waveNoise(m * 6.1 + 3.0), waveNoise(m.yx * 5.7 + 29.0)) - 0.8;
          vec3 soft = texture2D(map, vMapUv, 2.0).rgb, own = texture2D(map, vMapUv).rgb;
          float green = smoothstep(0.02, 0.20, (soft.g - soft.b) / max(soft.g, 0.004));
          vec3 sharp = texture2D(map, vMapUv + fray * mix(0.35, 1.5, green) * smoothstep(0.8, 0.2, wide2) / ${span.toFixed(1)}).rgb;
          diffuseColor.rgb = max(diffuseColor.rgb + diffuse * (sharp - own + (sharp - soft) * 0.8) * close, diffuseColor.rgb * 0.45);
          float grass = smoothstep(0.10, 0.34, (soft.g - soft.b) / max(soft.g, 0.004));
          vec4 seen4 = smoothstep(vec4(1.1), vec4(0.35), wide2 * vec4(9.0, 3.4, 1.1, 0.35));
          float blades = (waveNoise(m * vec2(9.0, 7.6)) - 0.5) * 0.62 * seen4.x + (waveNoise(m * 3.4 + 7.0) - 0.5) * 0.52 * seen4.y
            + (waveNoise(m * 1.1 + 3.0) - 0.5) * 0.34 * seen4.z + (waveNoise(m * 0.35) - 0.5) * 0.16 * seen4.w;
          float worn = waveNoise(m * 0.42 + 21.0), crack = 1.0 - smoothstep(0.0, 0.035, abs(waveNoise(m * 0.55 + 4.0) - 0.5));
          float asphalt = (waveNoise(m * vec2(9.0, 8.3) + 5.0) - 0.5) * 0.24 * seen4.x + (waveNoise(m * 3.4) - 0.5) * 0.16 * seen4.y
            + (worn - 0.5) * 0.14 * seen4.w - 0.22 * crack * smoothstep(0.55, 0.75, worn) * seen4.y;
          diffuseColor.rgb *= 1.0 + close * mix(asphalt, blades, grass);
          // The light paving clips in the air picture. Roll off the highlights while keeping the joints.
          float pale = smoothstep(.46, .88, min(own.r, min(own.g, own.b)));
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb, diffuse * vec3(.74,.705,.64)), pale);
        }
        // The pools are lit from below in the evening.
        vec3 pool = min(texture2D(map, vMapUv).rgb, texture2D(map, vMapUv, 2.0).rgb * 1.15);
        float turquoise = smoothstep(0.10, 0.26, pool.b - pool.r) * smoothstep(0.02, 0.12, pool.g - pool.r) * smoothstep(0.32, 0.48, pool.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.036, 0.046) * (0.7 + 0.5 * waveNoise(vGround.xz * 5.0)), turquoise * smoothstep(0.15, 0.6, uDoralNight) * 0.85);
        vec2 rim = min(vMapUv, 1.0 - vMapUv);
        ${clock ? "if (water > 0.5) diffuseColor.rgb += uDoralNight * vec3(0.001, 0.017, 0.024);" : ""}
        diffuseColor.a = opacity * smoothstep(0.0, ${edge.toFixed(3)}, min(rim.x, rim.y));`);
  };
  return mat;
}

/** The land beyond the pictures: the mean colour of the widest one, out to where the haze has taken everything. */
function farLand(mat: MeshBasicMaterial, uv: string, beyond = false): MeshBasicMaterial {
  const display = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    display(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGround;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;"
        // Past the reach of the camera it lies at the very back, seen only where nothing else is drawn.
        + (beyond ? "\ngl_Position.z = gl_Position.w * 0.999999;" : ""));
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vGround;")
      .replace("#include <map_fragment>", `
        vec2 town = ${uv};
        diffuseColor.rgb *= mix(texture2D(map, vec2(0.5), 12.0).rgb, texture2D(map, abs(fract(town * 0.5) * 2.0 - 1.0), 2.0).rgb, 0.45);`);
  };
  mat.customProgramCacheKey = () => `doral-air-far-land-${beyond}`;
  return mat;
}

export class DoralAerialGround {
  readonly meshes: readonly Mesh[];
  /** The two wider pictures with their ground, for the roofs of the town. */
  readonly town: readonly (readonly [picture: Texture, rect: Rect])[];
  private readonly pool: Mesh;
  private readonly clock = { value: 0 };
  private readonly land: Mesh;
  private readonly beyond: Mesh;

  private constructor(textures: readonly Texture[], display: (mat: MeshBasicMaterial) => MeshBasicMaterial) {
    const pictures = PICTURES.map(([, [x0, z0, x1, z1], lift, edge], k) => {
      const mat = withWater(display(new MeshBasicMaterial({
        map: textures[k]!, transparent: true, depthWrite: false, toneMapped: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      })), edge, (x1 - x0) * CITY_UNIT);
      mat.customProgramCacheKey = () => `doral-air-ground-${edge}`;
      const mesh = new Mesh(new PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), mat);
      mesh.position.set((x0 + x1) / 2, GROUND_Y + lift, (z0 + z1) / 2);
      mesh.renderOrder = -4 + k; mesh.frustumCulled = false;
      return mesh;
    });
    const lands: Mesh[] = [new CircleGeometry(1, 96), flatRing(0.98, 60, 96)].map((shape, k) => {
      const mesh = new Mesh(shape.rotateX(-Math.PI / 2), farLand(display(new MeshBasicMaterial({
        map: textures[0]!, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: !k, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      })), `(vGround.xz - vec2(${CX.toFixed(1)}, ${CZ.toFixed(1)})) / ${(2 * FAR).toFixed(1)} + 0.5`, k > 0));
      mesh.position.y = GROUND_Y + 0.024;
      mesh.renderOrder = -5 - k; mesh.frustumCulled = false;
      return mesh;
    });
    this.land = lands[0]!; this.beyond = lands[1]!;
    this.town = [[textures[1]!, PICTURES[1]![1]], [textures[0]!, PICTURES[0]![1]]];
    const deck = withWater(display(new MeshBasicMaterial({ map: textures[2]!, side: DoubleSide, toneMapped: false })), .03, (AX1 - AX0) * CITY_UNIT, this.clock);
    deck.customProgramCacheKey = () => "doral-pool";
    this.pool = new Mesh(poolGeometry(), deck);
    this.meshes = [...lands, ...pictures, this.pool];
  }

  static async load(loader: TextureLoader, base: string, anisotropy: number, display: (mat: MeshBasicMaterial) => MeshBasicMaterial, phone = false): Promise<DoralAerialGround> {
    const textures = await Promise.all(PICTURES.map(([file]) => loader.loadAsync(`${base}doral-scene/${file}`)));
    if (phone) await Promise.all([limitPicture(textures[0]!, 512), limitPicture(textures[1]!, 1024)]);
    for (const tex of textures) asPicture(tex, anisotropy);
    return new DoralAerialGround(textures, display);
  }

  /** opacity: 0 on the street, 1 from 60 m up. gain: light of the hour. */
  sync(opacity: number, gain: number, eye: AxisView["perspective"], clock = 0): void {
    this.clock.value = clock;
    const reach = eye ? eye.far * 0.97 : FAR;
    for (const mesh of [this.land, this.beyond]) {
      if (eye) { mesh.position.x = eye.eye[0] ?? CX; mesh.position.z = eye.eye[2] ?? CZ; }
      mesh.scale.set(reach, 1, reach);
    }
    for (const mesh of this.meshes) {
      const mat = mesh.material as MeshBasicMaterial;
      mesh.visible = mesh === this.pool ? opacity < 1 : opacity > 0;
      mat.opacity = mesh === this.pool ? 1 : opacity;
      mat.color.setRGB(gain, gain, gain, SRGBColorSpace);
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      const mat = mesh.material as MeshBasicMaterial;
      mesh.geometry.dispose(); mat.map?.dispose(); mat.dispose();
    }
  }
}

export function asPicture(tex: Texture, anisotropy: number): Texture {
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = anisotropy;
  return tex;
}
