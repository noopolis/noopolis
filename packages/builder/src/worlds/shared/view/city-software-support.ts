import { lamplight, type CityLight } from "../layout/city-lighting.ts";
import type { DistrictMark, Rect, Surface } from "../layout/city-district-backdrop.ts";
import type { Point, ScreenPoint } from "../layout/scene-camera.ts";
import type { TrafficPlacement } from "../layout/traffic-render.ts";
import type { MeshFace } from "../three/city-mesh.ts";
import type { MeshLayer, Overlay, SceneMesh, TrafficItem } from "../three/scene-input.ts";

export interface PixelImage { width: number; height: number; data: Uint8ClampedArray }

// A face the robot builders tinted: red carries the instance's enamel shade.
export type PaintedFace = MeshFace & { tint?: number };

// What paintFace places a face with: a traffic body, or a label that projects its own points.
export type PaintItem = (TrafficPlacement & { ink: readonly number[] }) | { project(point: Point): ScreenPoint; ink?: undefined };

// A district title as the street's district view prepares it.
export interface TitleLabel { mesh: SceneMesh; accent: SceneMesh; project(point: Point): ScreenPoint; x: number; y: number; width: number; height: number }
export interface Boundary extends DistrictMark { wash: SceneMesh; line: SceneMesh; alpha: number; title?: TitleLabel | undefined }
export interface PaintDistricts { titles?: readonly TitleLabel[] | undefined; highlight?: Boundary | null | undefined }

// A street overlay: the cutaway layers, plus the street scenery and preview a street edit shows.
export interface PreviewMark { center: Point; extent: readonly number[]; alpha: number; mesh: SceneMesh }
export interface PaintOverlay extends Overlay {
  id?: string | undefined;
  staticBackdrop?: SceneMesh | null | undefined;
  streetScenery?: boolean | undefined;
  preview?: PreviewMark | null | undefined;
}

export interface PaintMotion { reducedMotion?: boolean | undefined; tick?: number | undefined }

export interface BodySection { hidden: ReadonlySet<string>; parts: TrafficItem[]; ids?: Set<string> }
export interface BodyFrame { base?: BodySection; layers: Map<MeshLayer, BodySection>; traffic?: TrafficItem[]; idleVisible: boolean }

// The pixel buffers of one canvas size: the live frame and its clean backdrop, with depth and emission.
export interface Buffers {
  image: PixelImage;
  depth: Float32Array;
  basePixels: Uint8ClampedArray;
  baseDepth: Float32Array;
  emission: Uint8Array;
  baseEmission: Uint8Array;
  surfaces: Surface[];
  lit: PixelImage | null;
}

export function sameFigures(a: ReadonlySet<string> | null | undefined, b: ReadonlySet<string> | null | undefined): boolean {
  if (a === b) return true;
  if ((a?.size || 0) !== (b?.size || 0)) return false;
  for (const id of a || []) if (!b?.has(id)) return false;
  return true;
}

// Per channel, a table from a source value to its lit value, without and with the lamp glow.
type ToneTable = readonly [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray];
export type ToneTables = readonly [ToneTable, ToneTable];

export function toneTables({ gain, glow }: CityLight): ToneTables {
  const channel = (strength: number, scale: number, lamp: number): Uint8ClampedArray =>
    Uint8ClampedArray.from({ length: 256 }, (_, value) => value * scale * (1 - strength) + 255 * lamp * strength);
  const table = (strength: number): ToneTable => [
    channel(strength, gain[0], lamplight[0]), channel(strength, gain[1], lamplight[1]), channel(strength, gain[2], lamplight[2]),
  ];
  return [table(0), table(glow)];
}

export function join(a: Rect | null | undefined, b: Rect | null | undefined): Rect | null | undefined {
  if (!a || !b) return a || b;
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}
