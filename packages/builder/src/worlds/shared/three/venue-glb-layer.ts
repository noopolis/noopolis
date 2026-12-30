// Authored PBR glTF venue layer (Doral G20 entrance, welcome spot, family terrace, plenary hall & bilateral salon):
// loads light-baked .glb venue models (WebP or KTX2 pictures) lazily per camera zone from #venue-models,
// lights each zone with calibrated PMREM + physical lights, and integrates cleanly with Detailed look at 60 FPS.
import {
  BoxGeometry, Color, DirectionalLight, DoubleSide, Group, HemisphereLight, Mesh, MeshStandardMaterial, PCFSoftShadowMap, PointLight,
  type Material, type Object3D, type Texture, type WebGLRenderer,
} from "three";
import type { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { loadVenueModel } from "#venue-models";
import { requestLibrary } from "./library/index.ts";
import { clearRetryPause, nextRetryAt, nowMs, renderLook } from "../../core/index.ts";
import type { AxisView } from "./axis-camera.ts";
import type { SceneLighting } from "./scene-frame.ts";
import { CourtView, limitCourt } from "./doral-textures.ts";
import { foyerFloor, hallExits } from "./doral-exits.ts";
import { joinSmall } from "./doral-part-pieces.ts";
import {
  applyFilmicPbr, buildClubhouseGlassTex, buildGlassReflectionEnv, buildInteriorPmrem, buildMiamiPmrem,
  buildSunlitSkyDome, buildWovenCarpetBump, calibrateFountainMaterial,
  calibrateLettersMaterial, type VenueShaderUniforms,
} from "./venue-glb-env.ts";
import { hallSpot, COURT_BUILDINGS, COURT_SEEN, HALL_OUTSIDE, VENUE_ZONES, type AssetSpec, type VenueZoneId, type VenueZoneSpec } from "./venue-zones.ts";

const METERS_TO_UNITS = 1 / 2.4;
const DAY_GAIN = 1.15; // light of the city on a clear day
/** Hall colours, each brought to the same surface in the broadcast pictures of the summit (linear factors). */
const HALL_TONES: Readonly<Record<string, readonly [number, number, number]>> = {
  Plenary_Ivory_Wall: [2.00, 2.30, 2.36], Plenary_Ceiling_White: [1.20, 1.20, 1.20], Plenary_Walnut: [1.24, 1.27, 1.32], Plenary_Walnut_Apron: [0.70, 0.72, 0.74],
  Plenary_Stage_Backdrop: [1.52, 1.36, 1.44],
};
const NONE: ReadonlySet<number> = new Set();

interface ZoneRuntime {
  readonly spec: VenueZoneSpec;
  readonly root: Group;
  readonly lights: (DirectionalLight | HemisphereLight | PointLight)[];
  requested: boolean;
  readonly loaded: Set<string>;
  readyCount: number;
  failed?: boolean;
  retryAt: number;
}

export class VenueGlbLayer {
  private readonly renderer: WebGLRenderer;
  private readonly zones = new Map<VenueZoneId, ZoneRuntime>();
  private readonly uniforms: VenueShaderUniforms = { detailed: { value: 0 }, light: { value: new Color(1, 1, 1) } };
  private readonly outdoor: VenueShaderUniforms = { exterior: true, detailed: this.uniforms.detailed, light: { value: new Color(1, 1, 1) } };
  private courtDrawn = false;
  private active: Group | undefined;
  private readonly courtView = new CourtView();
  private courtChanged = false;
  private envMiami: Texture | null = null;
  private envPlenary: Texture | null = null;
  private envBilateral: Texture | null = null;
  private readonly extraEnvs: Texture[] = [];
  private carpetBump: Texture | null = null;
  private clubhouseGlassTex: Texture | null = null;
  private ktx2: KTX2Loader | null = null;
  private loadingCount = 0;
  private changed = false;
  private disposed = false;

  constructor(renderer: WebGLRenderer) {
    this.renderer = renderer;
    for (const spec of VENUE_ZONES) this.zones.set(spec.id, this.createZone(spec));
  }

  private createZone(spec: VenueZoneSpec): ZoneRuntime {
    const root = new Group();
    root.position.set(spec.origin[0], spec.origin[1], spec.origin[2]);
    root.scale.setScalar(METERS_TO_UNITS);
    const lights: (DirectionalLight | HemisphereLight | PointLight)[] = [];
    if (spec.id === "welcome") {
      // Clear Florida cobalt sky dome + one low sun from the right; warm stone bounce keeps hedge sides fresh green.
      const hemi = new HemisphereLight(0xdcebff, 0x585244, 1.15);
      const key = new DirectionalLight(0xfff9ee, 3.95);
      key.position.set(40, 30, -10);
      key.target.position.set(0.0, 5.5, -12);
      key.castShadow = false;
      // Dimly lit warm taupe-ivory foyer interior behind the open ground door in standalone zone (no black hole!)
      const foyerBack = new Mesh(new BoxGeometry(6.2, 3.8, 0.2), new MeshStandardMaterial({ color: 0xcdc4b6, emissive: 0x24211d, roughness: 0.88 }));
      foyerBack.position.set(2.55, 2.45, -17.2);
      const foyerLamp = new PointLight(0xfff0dc, 2.6, 10, 1.2);
      foyerLamp.position.set(2.55, 3.35, -14.8);
      root.add(foyerBack, foyerLamp, hemi, key, key.target);
      lights.push(hemi, key, foyerLamp);
    } else if (spec.id === "terrace") {
      // Bright sunlit warm Miami family terrace: warm sun from front-right + bright sky dome (~255).
      const hemi = new HemisphereLight(0xfff2e4, 0x8a5b44, 0.90);
      const key = new DirectionalLight(0xffead0, 2.55);
      key.position.set(22, 34, 26);
      key.target.position.set(0, 2, -10);
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.camera.near = 4;
      key.shadow.camera.far = 110;
      key.shadow.camera.left = -28;
      key.shadow.camera.right = 28;
      key.shadow.camera.top = 22;
      key.shadow.camera.bottom = -16;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.03;
      root.add(buildSunlitSkyDome(90), hemi, key, key.target);
      lights.push(hemi, key);
    } else if (spec.id === "plenary") {
      // The baked light gives the walls, ceiling, table and flags their colours; these lamps only shine on polished edges.
      const hemi = new HemisphereLight(0xfff4ec, 0x4e443a, 0.32);
      const key = new DirectionalLight(0xfff0e2, 1.45);
      key.position.set(0.4, 3.6, -10.4);
      key.target.position.set(0.4, 0.74, -4.6);
      root.add(hemi, key, key.target);
      lights.push(hemi, key);
      for (const [lx, ly, lz] of [[-0.96, 2.22, -4.08], [1.32, 2.22, -4.08]] as const) {
        const p = new PointLight(0xffeedf, 0.28, 10.8, 0.80);
        p.position.set(lx, ly, lz);
        root.add(p);
        lights.push(p);
      }
    } else if (spec.id === "bilateral") {
      // Warm cream salon broadcast specular fill (baked Cycles GI drives damask walls ~[225,222,205] & cloth fold shadows).
      const hemi = new HemisphereLight(0xfff9ee, 0xc4beb2, 0.92);
      const key = new DirectionalLight(0xfff6e8, 1.15);
      key.position.set(3.2, 4.2, 4.5);
      key.target.position.set(0, 1.2, -1.8);
      root.add(hemi, key, key.target);
      lights.push(hemi, key);
      for (const [lx, ly, lz] of [[-2.4, 3.6, 2.2], [2.4, 3.6, 2.2], [0.0, 3.2, -0.8]] as const) {
        const p = new PointLight(0xfff8ee, 0.52, 22, 0.5);
        p.position.set(lx, ly, lz);
        root.add(p);
        lights.push(p);
      }
    }
    return { spec, root, lights, requested: false, loaded: new Set(), readyCount: 0, retryAt: 0 };
  }

  pending(): boolean { return this.changed || this.courtChanged || this.loadingCount > 0; }

  /** Do not clear the canvas between the first indoor frame and the arrival of the last chair. */
  hold(view: AxisView): boolean {
    if (!hallSpot(view)) return false;
    requestLibrary();
    const hall = this.zones.get("plenary")!;
    this.ensureZoneLoaded(hall, view.w < 640);
    return !hall.failed && hall.readyCount < hall.spec.assets.length;
  }

  /** The plenary hall is drawn round the eye. */
  indoors = false;
  private readonly flowers: Mesh[] = [];

  /** Plain city shells that give way to the houses of the court while those are drawn. */
  hiddenIds(): ReadonlySet<number> { return this.courtDrawn ? COURT_BUILDINGS : NONE; }

  emit(list: Object3D[], lighting: SceneLighting, view: AxisView, opened: boolean): void {
    this.changed = false;
    const before = this.courtDrawn;
    this.courtDrawn = this.indoors = false;
    const previous = this.active;
    this.active = undefined;
    this.emitZone(list, lighting, view, opened);
    // Keep decoded copies for the return journey, but only one room on a phone's graphics card.
    if (previous && previous !== this.active && view.w < 640) this.release([previous]);
    this.courtChanged = this.courtDrawn !== before; // The shells follow one frame later.
  }

  private emitZone(list: Object3D[], lighting: SceneLighting, view: AxisView, opened: boolean): void {
    this.uniforms.detailed.value = renderLook() === "detailed" ? 1 : 0;
    // From 60 m up the air picture shows the houses, and flat views keep the city's own.
    const eye = view.perspective?.eye;
    if (!eye || (eye[1] ?? 0) * 2.4 >= 60) return;
    const near = (zone: ZoneRuntime): number => Math.hypot((eye[0] ?? 0) - zone.spec.origin[0], (eye[2] ?? 0) - zone.spec.origin[2]);
    const inside = (zone: ZoneRuntime): boolean => zone.spec.id === "plenary" ? !!hallSpot(view) : near(zone) < zone.spec.radius && (eye[1] ?? 0) < zone.spec.maxEyeY;
    const court = this.zones.get("welcome")!;
    const hall = this.zones.get("plenary")!;
    const outside = near(court) < COURT_SEEN || near(hall) < 38
      || (eye[2] ?? 0) > 20 && (eye[2] ?? 0) < 88 && Math.abs((eye[0] ?? 0) + 165) < 42;
    const zone = [...this.zones.values()].find((z) => z !== court && inside(z)) ?? (outside ? court : undefined);
    if (!zone) return;
    this.ensureZoneLoaded(zone, view.w < 640);
    if (zone.readyCount < zone.spec.assets.length) return;
    if (zone.spec.env === "miami" && !this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFSoftShadowMap;
    }
    if (zone === court) {
      this.courtDrawn = true;
      // From a hundred metres and eye height the flowers of the court are lost behind their own hedge.
      const flowers = near(court) < 40 || (eye[1] ?? 0) > 2;
      for (const bed of this.flowers) bed.visible = flowers;
      zone.root.updateMatrixWorld(true);
      this.courtView.set(view, zone.root, part => this.release([part]));
      const hall = zone.root.getObjectByName(`Venue_${HALL_OUTSIDE}`);
      if (hall && opened) hall.visible = false;
      // The baked light is a clear day: late sun and night take it down with the light of the city.
      const [r, g, b] = lighting.gain.map((v) => Math.min(1, v / DAY_GAIN) ** 2.2) as [number, number, number];
      const mean = (r + g + b) / 3, golden = lighting.sun?.golden ?? 0, soft = 0.6 * golden;
      // The walls keep their cream in the shade of the low sun.
      this.outdoor.light.value.setRGB(r + (mean - r) * soft, (g + (mean - g) * soft) * (1 + 0.06 * golden), (b + (mean - b) * soft) * (1 - 0.24 * golden));
    }
    this.indoors = zone.spec.id === "plenary" && !!zone.root.getObjectByName("Venue_plenary");
    if (zone !== court) zone.root.updateMatrixWorld(true);
    this.active = zone.root;
    list.push(zone.root);
  }

  private ensureZoneLoaded(zone: ZoneRuntime, isPhone: boolean): void {
    if (zone.requested || nowMs() < zone.retryAt) return;
    zone.requested = true;
    zone.failed = false;
    const envMap = zone.spec.env === "miami"
      ? (this.envMiami ??= buildMiamiPmrem(this.renderer))
      : zone.spec.env === "plenary"
        ? (this.envPlenary ??= buildInteriorPmrem(this.renderer, "plenary"))
        : (this.envBilateral ??= buildInteriorPmrem(this.renderer, "bilateral"));
    const envScale = zone.spec.id === "plenary" ? 0.16 : zone.spec.id === "welcome" ? 0.55 : 0.85;
    for (const asset of zone.spec.assets) {
      if (zone.loaded.has(asset.key)) continue;
      zone.loaded.add(asset.key);
      const file = isPhone ? asset.phone : asset.desktop;
      this.loadingCount++;
      void this.loadOne(asset, file, zone.root, envMap, envScale, zone);
    }
  }

  private async loadOne(
    asset: AssetSpec, file: string, targetRoot: Group, envMap: Texture | null, envScale: number, zone: ZoneRuntime,
  ): Promise<void> {
    try {
      const [bytes, { GLTFLoader }, { MeshoptDecoder }, { KTX2Loader: Ktx2 }] = await Promise.all([
        loadVenueModel(file),
        import("three/examples/jsm/loaders/GLTFLoader.js"),
        import("three/examples/jsm/libs/meshopt_decoder.module.js"),
        import("three/examples/jsm/loaders/KTX2Loader.js"),
      ]);
      if (this.disposed) return;
      if (!bytes) throw Error("Missing venue part");
      await MeshoptDecoder.ready;
      this.ktx2 ??= new Ktx2().setWorkerLimit(2).detectSupport(this.renderer);
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(this.ktx2);
      const gltf = await loader.parseAsync(bytes.slice().buffer, "");
      if (this.disposed) return;

      if (zone.spec.id === "welcome" && file === asset.phone) {
        await limitCourt(gltf.scene, 512);
        if (this.disposed) return;
      }

      // Extract embedded Cycles GI lightmap (__VenueLmGi) & courtyard glass reflection probe (__VenueGlassEnv)!
      let lmTex: Texture | null = null;
      let glassEnv: Texture | null = null;
      gltf.scene.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const m0 = Array.isArray(node.material) ? node.material[0] : node.material;
        if (m0 instanceof MeshStandardMaterial && m0.name.includes("__VenueLmGi") && m0.map) {
          lmTex = m0.map;
          lmTex.channel = 1;
          node.visible = false;
        } else if (m0 instanceof MeshStandardMaterial && m0.name.includes("__VenueGlassEnv") && m0.map) {
          glassEnv = buildGlassReflectionEnv(this.renderer, m0.map);
          if (glassEnv) this.extraEnvs.push(glassEnv);
          node.visible = false;
        }
      });

      const instances: Object3D[] = [];
      for (let i = 0; i < asset.placements.length; i++) {
        const p = asset.placements[i]!;
        const inst = i === 0 ? gltf.scene : gltf.scene.clone(true);
        inst.name = `Venue_${p.id}`;
        inst.position.set(p.posM[0], p.posM[1], p.posM[2]);
        if (p.yaw) inst.rotation.y = p.yaw;
        if (p.scale) inst.scale.setScalar(p.scale);
        instances.push(inst);
      }
      const noShadow = Boolean(asset.noShadow) || asset.key === "paving" || zone.spec.id === "welcome" || zone.spec.env === "plenary" || zone.spec.env === "bilateral";
      const isFountain = asset.key === "welcome-fountain";
      const isLetters = asset.key === "welcome-letters";
      const lmGain = asset.lmGain ?? (zone.spec.id === "plenary" ? 0.88 : zone.spec.id === "bilateral" ? 1.05 : zone.spec.id === "welcome" ? 1.7 : zone.spec.id === "terrace" ? 0.67 : 1.0);
      const needsCarpet = zone.spec.id === "welcome" || zone.spec.id === "terrace";
      const carpetTex = needsCarpet ? (this.carpetBump ??= buildWovenCarpetBump()) : null;
      for (const inst of instances) {
        inst.traverse((node) => {
          if (!(node instanceof Mesh) || !node.visible) return;
          if (isFountain && /basin|poolwater/i.test(node.name)) { node.visible = false; return; }
          node.geometry.computeBoundingSphere();
          node.frustumCulled = true;
          node.castShadow = !noShadow && !isFountain;
          node.receiveShadow = !noShadow;
          const hasUv0 = Boolean(node.geometry.getAttribute("uv"));
          const hasUv1 = Boolean(node.geometry.getAttribute("uv1"));
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (let mi = 0; mi < mats.length; mi++) {
            let m = mats[mi]!;
            m.forceSinglePass = true;
            if (m instanceof MeshStandardMaterial) {
              if (isFountain) {
                m = calibrateFountainMaterial(m, hasUv0);
                if (!hasUv0) m.color.multiplyScalar(0.7);
                if (Array.isArray(node.material)) node.material[mi] = m;
                else node.material = m;
              } else if (isLetters) {
                m = calibrateLettersMaterial(m, node.name);
                if (Array.isArray(node.material)) node.material[mi] = m;
                else node.material = m;
              } else if (carpetTex && /carpet/i.test(m.name)) {
                m.bumpMap = carpetTex;
                m.bumpScale = 0.024;
                if (m.name.includes("Terrace_Scarlet")) {
                  m.roughness = 1.0;
                  m.color.setRGB(1.20, 0.04, 0.02);
                }
              } else if (m.name.includes("Poinsettia_Red")) {
                m.color.setRGB(0.95, 0.12, 0.12);
              } else if (zone.spec.id === "welcome" && m.name.includes("BoxwoodLeafSun")) {
                m.color.setRGB(0.24, 0.28, 0.15);
                m.roughness = 0.95;
              } else if (zone.spec.id === "welcome" && m.name.includes("BoxwoodLeafDark")) {
                m.color.setRGB(0.39, 0.45, 0.24);
              } else if (zone.spec.id === "welcome" && m.name.includes("BoxwoodCore")) {
                m.color.setRGB(0.03, 0.04, 0.02);
              } else if (m.name.includes("Welcome_Garden_Stone")) {
                m.color.setRGB(0.68, 0.71, 0.77);
              } else if (m.name.includes("Welcome_Garden_FarStone")) {
                m.color.setRGB(0.95, 0.97, 1.0);
              } else if (/Welcome_(Card_Plants|Garden_HedgeTile|Garden_BedTile)/.test(m.name)) {
                m.color.setRGB(3.1, 2.9, 3.4).multiplyScalar(m.name.includes("HedgeTile") ? 1.35 : 1);
              } else if (m.name.includes("Welcome_Rotunda_SkyGlass")) {
                m.emissive.setRGB(0.030, 0.115, 0.27);
              } else if (m.name === "Doral_Glass") {
                m.map = (this.clubhouseGlassTex ??= buildClubhouseGlassTex());
                m.color.setRGB(1.0, 1.0, 1.0);
                m.roughness = 0.06;
                m.metalness = 0.28;
              }
              const tone = HALL_TONES[m.name];
              if (tone) m.color.setRGB(...tone);
              if (/flag|card_|hedge/i.test(m.name)) m.side = DoubleSide;
            }
            const isDoorGlass = m instanceof MeshStandardMaterial && m.name.includes("Welcome_Door_Glass");
            const isScarletCarpet = m instanceof MeshStandardMaterial && /carpet/i.test(m.name);
            const isGalleryDark = m instanceof MeshStandardMaterial && m.name.includes("Terrace_Gallery_Door_Glow");
            const isRotSkyGlass = m instanceof MeshStandardMaterial && m.name.includes("Welcome_Rotunda_SkyGlass");
            const matEnv = isDoorGlass && glassEnv ? glassEnv : envMap;
            const matEnvScale = isFountain || isScarletCarpet ? 0.0 : m.name.includes("Welcome_Pool_Water") ? 0.12 : isGalleryDark ? 0.08 : isRotSkyGlass ? 0.18 : isDoorGlass && glassEnv ? 1.0 : envScale;
            const isWelcomeWall = m instanceof MeshStandardMaterial && (m.name.includes("Welcome_Sunlit") || m.name.includes("Welcome_Cream") || m.name.includes("Welcome_Door_White"));
            const lmFloor = isWelcomeWall ? 0.075 : m instanceof MeshStandardMaterial && m.name.includes("Terrace_Cream") ? 0.11 : 0.0;
            applyFilmicPbr(m, matEnv, zone.spec.id === "welcome" ? this.outdoor : this.uniforms, matEnvScale, hasUv1 ? lmTex : null, lmGain, lmFloor);
          }
        });
        if (zone.spec.id === "welcome") {
          joinSmall(inst);
          inst.traverse((node) => { if (node instanceof Mesh && !Array.isArray(node.material) && (node.material as Material).name === "Welcome_Card_Plants") this.flowers.push(node); });
        }
        if (asset.key === "plenary") inst.add(hallExits());
        if (asset.key === HALL_OUTSIDE) inst.add(foyerFloor());
        targetRoot.add(inst);
      }
      clearRetryPause(`venue:${zone.spec.id}:${asset.key}`);
      zone.readyCount++;
    } catch (error) {
      zone.failed = true;
      zone.requested = false;
      zone.loaded.delete(asset.key);
      zone.retryAt = nextRetryAt(`venue:${zone.spec.id}:${asset.key}`);
      console.warn(`Venue asset ${file} skipped:`, error);
    } finally {
      this.changed = true;
      this.loadingCount--;
    }
  }

  private release(roots: readonly Object3D[]): void {
    const mats = new Set<Material>(), texs = new Set<Texture>();
    for (const grp of roots) {
      grp.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        for (const m of Array.isArray(node.material) ? node.material : [node.material]) mats.add(m);
      });
    }
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && typeof v === "object" && "isTexture" in v && v.isTexture) texs.add(v as Texture);
      m.dispose();
    }
    for (const t of texs) if (this.disposed || !t.isRenderTargetTexture) t.dispose();
  }

  dispose(): void {
    this.disposed = true;
    this.release(Array.from(this.zones.values(), (z) => z.root));
    const own = [this.envMiami, this.envPlenary, this.envBilateral, this.carpetBump, this.clubhouseGlassTex, this.ktx2];
    for (const e of [...own, ...this.extraEnvs]) e?.dispose();
    for (const z of this.zones.values()) for (const l of z.lights) l.dispose();
  }
}
