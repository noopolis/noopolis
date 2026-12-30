// Doral from the air: the public air picture lies on the ground and on the roofs, and measured trees, the picture's own
// parked cars and houses at measured heights stand on it. Below 60 m the picture fades into the scanned ground.
import {
  DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, SRGBColorSpace, Texture, TextureLoader, Vector3, type WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CITY_UNIT } from "@noopolis/model";
import type { AxisView } from "./axis-camera.ts";
import { AX0, AX1, AZ0, AZ1, type AerialLod } from "./doral-aerial-geo.ts";
import { asPicture, DoralAerialGround, type Rect } from "./doral-aerial-ground.ts";
import { buildAerialHouses, finishRoof, withWindows, type RoofPolySpec } from "./doral-aerial-buildings.ts";
import { DoralAirLamps } from "./doral-air-lamps.ts";
import { DoralAirTrees } from "./doral-air-trees.ts";
import { DoralParkedCars } from "./doral-parked-cars.ts";
import { outdoorGain } from "./doral-night.ts";
import { DORAL_FILM_GLSL, doralHorizon, doralNight } from "./doral-film-tone.ts";
import { syncPbrCamera } from "./doral-entrance-lighting.ts";
import { DORAL_DETAIL_ENTRANCE_ID } from "./doral-entrance-placements.ts";
import type { SceneLighting } from "./scene-frame.ts";
import type { StreetCarPlacement } from "./street-car-catalog.ts";
import { DoralTreeSwap } from "./doral-tree-swap.ts";
import type { SitePalm } from "./doral-site-palms.ts";

interface LidarSiteData {
  readonly trees: readonly number[];
  readonly treeStride: number;
  /** The mapped trees of the town around the measured resort, in the same layout. */
  readonly townTrees?: readonly number[];
  readonly roofPolys?: readonly RoofPolySpec[];
  /** The mapped houses around the measured resort, in the same layout. */
  readonly townPolys?: readonly RoofPolySpec[];
  /** Parked cars of the air picture: x and z in hundredths, heading in degrees, paint r, g, b. */
  readonly cars?: readonly number[];
  /** What each of them is: 1 sedan, 2 SUV, 3 van. */
  readonly carKinds?: readonly number[];
  /** Bays of the car parks: x and z in hundredths, heading in degrees, what stands there (scripts/build-doral-parking.py). */
  readonly bays?: readonly number[];
  /** Mapped street lamps around the resort: x and z in tenths. */
  readonly lamps?: readonly number[];
}


/** The city is drawn into an off-screen picture, where three.js leaves colours linear: write display values here, ready for the film tone.
 * Humid air lies over all: a little on the resort, everything from about 9 km. */
function asDisplayColor<M extends MeshBasicMaterial>(mat: M): M {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uDoralNight: doralNight, uHaze: doralHorizon });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSeen;")
      .replace("#include <fog_vertex>", "vSeen = mvPosition.xyz;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uHaze;\nvarying vec3 vSeen;\n" + DORAL_FILM_GLSL)
      .replace("#include <colorspace_fragment>", `gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, 1.0 - exp(-pow(length(vSeen) * ${(CITY_UNIT / 3300).toFixed(6)}, 1.5)));
        gl_FragColor.rgb = doralFilmInput(sRGBTransferOETF(gl_FragColor).rgb);`);
  };
  return mat;
}
/** Crowns take their leaf colours from the air picture where it shows leaves, else the tree's mean tint. Trunks keep theirs. */
function withPictureCrowns(mat: MeshBasicMaterial, picture: { value: Texture | null }): MeshBasicMaterial {
  const display = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    display(shader, renderer);
    shader.uniforms["uPicture"] = picture;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCrown;\nvarying float vShade;\nvarying float vTrunk;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 crownAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          crownAt = instanceMatrix * crownAt;
        #endif
        vCrown = vec3((crownAt.x - (${AX0})) / ${AX1 - AX0}, 1.0 - (crownAt.z - (${AZ0})) / ${AZ1 - AZ0}, smoothstep(0.40, 0.55, position.y));
        vTrunk = step(length(position.xz), 0.11) * step(position.y, 0.85);
        vShade = color.g;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uPicture;\nvarying vec3 vCrown;\nvarying float vShade;\nvarying float vTrunk;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 leaf = texture2D(uPicture, vCrown.xy).rgb;
        float green = smoothstep(0.12, 0.34, (leaf.g - leaf.b) / max(leaf.g, 0.004)) * smoothstep(1.12, 0.98, leaf.r / max(leaf.g, 0.004))
          * smoothstep(0.42, 0.22, leaf.g) * vCrown.z * step(max(abs(vCrown.x - 0.5), abs(vCrown.y - 0.5)), 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * leaf * (0.55 + 0.65 * vShade), 0.8 * green);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vec3(0.36, 0.30, 0.23) * vShade, step(0.99, vTrunk));`);
  };
  return mat;
}
/** Cards of scanned leaves: soft cut-out that keeps its cover in small sizes, and light from behind through the thin outer leaves. */
function withLeafCards(mat: MeshBasicMaterial, leaves: { value: Texture | null }): MeshBasicMaterial {
  const crown = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    crown(shader, renderer);
    shader.uniforms["uLeaves"] = leaves;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 leafAt;\nvarying vec3 vLeaf;\nvarying vec3 vFrom;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        if (leafAt.z < -1.5) transformed.y = (0.054 - 0.16 * leafAt.x) / instanceMatrix[1].y;`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        vLeaf = leafAt;
        vFrom = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uLeaves;\nvarying vec3 vLeaf;\nvarying vec3 vFrom;")
      .replace("#include <alphatest_fragment>", `#include <alphatest_fragment>
        if (vLeaf.z > 0.0) {
          vec4 card = texture2D(uLeaves, vLeaf.xy);
          vec2 px = fwidth(vLeaf.xy) * 512.0;
          if (card.a * (1.0 + 0.17 * max(0.0, log2(max(px.x, px.y)))) < 0.54) discard;
          float through = pow(max(dot(normalize(vFrom), vec3(0.68, 0.66, 0.32)), 0.0), 2.0) * smoothstep(0.5, 1.0, vLeaf.z);
          diffuseColor.rgb *= card.g * 4.65 * mix(vec3(1.0), vec3(1.45, 1.55, 0.70), through);
        } else if (vLeaf.z < 0.0) {
          vec3 p = (vFrom + cameraPosition) * 2.4;
          float rough = fract(sin(dot(floor(p * vec3(77.0, 16.0, 77.0)), vec3(13.13, 61.7, 37.5))) * 4173.32);
          float ridges = sin(98.0 * p.x + 82.0 * p.z + 1.7 * sin(p.y * 6.0 + p.x * 17.0));
          float closeBark = 1.0 - smoothstep(0.01, 0.06, length(fwidth(p)));
          vec3 bark = vec3(.33, .29, .24) * vShade * (.48 + .52 * smoothstep(.08, .68, p.y - .72));
          bark *= 1.0 + closeBark * (.24 * ridges + .42 * (rough - .5));
          vec3 soil = vec3(.074, .036, .017) * (.46 + .74 * smoothstep(.026, .10, vLeaf.x) + .36 * rough);
          diffuseColor.rgb = diffuse * (vLeaf.z < -1.5 ? soil : bark);
        }`);
  };
  mat.customProgramCacheKey = () => "doral-air-leaves";
  return mat;
}
const BASE = typeof import.meta !== "undefined" && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : "/";

const NONE: ReadonlySet<number> = new Set();
const altitudeM = (view: AxisView): number => view.perspective
  ? Math.max(0, (view.perspective.eye[1] ?? 20) * CITY_UNIT)
  : (view.w / Math.max(view.scale, 0.01)) * CITY_UNIT * 0.45;

/** Ground contact shadow opacity for tree crowns: fades out at dusk and night so ovals never double-darken building shade. */
export function treeShadeOpacity(elevation: number, shadowStrength: number, glow: number, drapeAlpha: number): number {
  const directSun = Math.max(0, Math.min(1, (elevation - 14) / 18)) * Math.max(0, shadowStrength) * Math.max(0, 1 - glow);
  return (0.26 - 0.06 * drapeAlpha) * directSun;
}

export class DoralAerialLayer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera();
  private readonly eyeBuf = new Vector3();
  private readonly root = new Group();
  private readonly picture: { value: Texture | null } = { value: null };
  private readonly treeMat = withPictureCrowns(
    asDisplayColor(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false })), this.picture);
  private readonly carMat = asDisplayColor(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false }));
  private readonly wallMat = withWindows(asDisplayColor(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false })));
  private trees: DoralAirTrees | null = null;
  private ground: DoralAerialGround | null = null;
  private readonly leaves: { value: Texture | null } = { value: null };
  private readonly leafMat = withLeafCards(withPictureCrowns(
    asDisplayColor(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false })), this.picture), this.leaves);
  private readonly houseMeshes: Mesh[] = [];
  private readonly roofMats: MeshBasicMaterial[] = [];
  private readonly houses = new Set<number>();
  private readonly swap = new DoralTreeSwap();
  private readonly site = fetch(`${BASE}doral-scene/lidar-site.json`).then(res => (res.ok ? res.json() as Promise<LidarSiteData> : null));
  private readonly lineMat = asDisplayColor(new MeshBasicMaterial({ color: 0xffffff, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: DoubleSide, toneMapped: false }));
  private parked: DoralParkedCars | null = null;
  private lamps: DoralAirLamps | null = null;
  private loadCount = 0;
  private dirty = false;
  private disposed = false;

  constructor(renderer: WebGLRenderer, phone = false) {
    this.renderer = renderer;
    this.camera.matrixAutoUpdate = false;
    this.scene.add(this.root);
    void this.initGroundAndRoofs(phone).finally(() => this.markReady());
    void this.initCarsAndLamps().finally(() => this.markReady());
  }

  private markReady(): void {
    this.loadCount += 1;
    this.dirty = true;
    if (this.loadCount >= 2 && typeof window !== "undefined") {
      Object.assign(window, { __doralAerialReady: true });
    }
  }

  private async initGroundAndRoofs(phone: boolean): Promise<void> {
    try {
      const loader = new TextureLoader();
      const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      const [ground, rTex, leaves, data] = await Promise.all([
        DoralAerialGround.load(loader, BASE, aniso, asDisplayColor, phone),
        loader.loadAsync(`${BASE}doral-scene/doral-aerial-roofs.webp`),
        loader.loadAsync(`${BASE}doral-scene/doral-aerial-leaves.webp`),
        this.site,
      ]);
      asPicture(rTex, aniso); asPicture(leaves, aniso);
      this.leaves.value = leaves;
      if (this.disposed) { ground.dispose(); rTex.dispose(); leaves.dispose(); return; }
      this.ground = ground;
      this.root.add(...ground.meshes);
      this.picture.value = rTex;
      if (!data) return;

      if (data.roofPolys?.length) {
        const [[mid, middle], [far, wide]] = ground.town as [[Texture, Rect], [Texture, Rect]];
        const inMid = ({ ring10: [x = 0, z = 0] }: RoofPolySpec): boolean => x / 10 > middle[0] + 12 && x / 10 < middle[2] - 12 && z / 10 > middle[1] + 12 && z / 10 < middle[3] - 12;
        const town = data.townPolys ?? [];
        this.addHouses(data.roofPolys, rTex);
        this.addHouses(town.filter(inMid), mid, middle);
        this.addHouses(town.filter(poly => !inMid(poly)), far, wide);
        this.houses.add(DORAL_DETAIL_ENTRANCE_ID);
      }

      this.trees = new DoralAirTrees([...data.trees, ...data.townTrees ?? []], data.trees.length, data.treeStride || 8, this.swap, this.treeMat, this.leafMat);
      this.root.add(this.trees.group);
      this.dirty = true;
    } catch (err) { console.warn("Doral aerial orthophoto/LiDAR did not load:", err); }
  }

  private addHouses(polys: readonly RoofPolySpec[], picture: Texture, rect?: Rect): void {
    const built = buildAerialHouses(polys, rect);
    if (!built) return;
    const roofMat = asDisplayColor(new MeshBasicMaterial({ map: picture, side: DoubleSide, toneMapped: false }));
    if (!rect) finishRoof(roofMat);
    this.roofMats.push(roofMat);
    for (const mesh of [new Mesh(built.roofs, roofMat), new Mesh(built.walls, this.wallMat)]) {
      mesh.frustumCulled = false;
      this.houseMeshes.push(mesh); this.root.add(mesh);
    }
    for (const poly of polys) this.houses.add(poly.idx);
  }

  private async initCarsAndLamps(): Promise<void> {
    try {
      const [models, data] = await Promise.all([new GLTFLoader().loadAsync(`${BASE}doral-scene/doral-parked.glb`), this.site]);
      if (this.disposed || !data) return;
      this.parked = new DoralParkedCars(models, data.bays ?? [], data.cars ?? [], data.carKinds ?? [], this.carMat, this.lineMat);
      this.lamps = new DoralAirLamps(data.lamps ?? []);
      this.root.add(this.parked.group, this.lamps.group);
      this.dirty = true;
    } catch (err) { console.warn("Doral parked cars did not load:", err); }
  }

  /** The city's houses that this layer draws itself in this view. */
  hiddenIds(view: AxisView): ReadonlySet<number> {
    return altitudeM(view) >= 60 ? this.houses : NONE;
  }

  /** The parked cars around the eye, for the layer of the finished street cars. */
  nearCars(): readonly StreetCarPlacement[] { return this.parked?.near ?? []; }

  /** The measured palms around the eye, nearest first, that the entrance layer shows as finished ones. */
  nearPalms(view: AxisView): readonly SitePalm[] { return altitudeM(view) < 14 ? this.swap.near(view.perspective?.eye) : []; }
  /** Leaves out the light copies of the palms that stand finished. */
  showPalms(standing: ReadonlySet<SitePalm>): void { this.swap.standing = standing; }

  render(view: AxisView, reach: number, lighting: SceneLighting, opened?: string | null, finishedCars?: ReadonlySet<StreetCarPlacement>, clock = 0): void {
    if (this.disposed || opened) return;
    const altM = altitudeM(view);
    const spanM = view.perspective ? Math.max(40, altM * Math.min(3.5, 2.3 * view.w / view.perspective.focal)) : (view.w / Math.max(view.scale, 0.01)) * CITY_UNIT;
    const wantLod: AerialLod = spanM < 260 && view.w > 600 ? "near" : (spanM < 1200 ? "mid" : "far");
    const drapeAlpha = Math.max(0, Math.min(1, (altM - 14) / 10));
    // From 60 m up the houses of the air picture stand in for the city's own (hiddenIds), below it the city draws them.
    for (const mesh of this.houseMeshes) mesh.visible = altM >= 60;

    doralNight.value = lighting.glow;
    const [gr, gg, gb] = lighting.gain;
    // Full day shows the air picture as taken; the gain is a display value, so take it back to linear.
    const gain = outdoorGain((gr + gg + gb) / 3, lighting.glow);
    this.ground?.sync(drapeAlpha, gain, view.perspective, clock);
    for (const mat of [this.treeMat, this.leafMat, this.carMat, this.wallMat, this.lineMat, ...this.roofMats]) mat.color.setRGB(gain * (1 - .1 * lighting.glow), gain, gain * (1 + .26 * lighting.glow), SRGBColorSpace);
    syncPbrCamera(this.camera, view, reach, this.eyeBuf);
    const [ex = 0, ey = 60, ez = 0] = view.perspective?.eye ?? [];
    const shade = treeShadeOpacity(lighting.sun?.elevation ?? 35, lighting.sun?.shadowStrength ?? 1, lighting.glow, drapeAlpha);
    this.trees?.look(this.camera, wantLod, altM >= 60, view.perspective?.focal ?? 0, shade, this.swap.standing);
    this.parked?.sync(this.eyeBuf.set(ex, ey, ez), this.camera, finishedCars);
    this.lamps?.sync(lighting.glow, drapeAlpha);
    const { autoClear, sortObjects } = this.renderer;
    this.renderer.autoClear = false;
    this.renderer.sortObjects = true; // ground, bay lines, shade and lamp pools lie on each other in their renderOrder
    this.renderer.render(this.scene, this.camera);
    Object.assign(this.renderer, { autoClear, sortObjects });
  }

  pending(): boolean { return this.loadCount < 2 || this.dirty; }
  begin(): void { this.dirty = false; }

  dispose(): void {
    this.disposed = true;
    this.ground?.dispose(); this.leaves.value?.dispose(); this.leafMat.dispose();
    for (const mesh of this.houseMeshes) mesh.geometry.dispose();
    for (const mat of this.roofMats) { mat.map?.dispose(); mat.dispose(); }
    this.trees?.dispose(); this.treeMat.dispose(); this.carMat.dispose(); this.lineMat.dispose(); this.parked?.dispose(); this.lamps?.dispose(); this.wallMat.dispose();
  }
}
