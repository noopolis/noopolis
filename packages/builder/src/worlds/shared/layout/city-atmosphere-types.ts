import type { WeatherStream } from "./city-weather-geometry.ts";
import type { SkyFrame } from "./city-weather-sky.ts";

export type SlotName = "ground" | "lamps" | "clouds" | "rain";
// The streams a frame hands over, by name, and the sky over them.
export type AtmosphereSource = Partial<Record<SlotName, WeatherStream | undefined>> & { sky?: SkyFrame | undefined };

// One primitive of an air stream with its centre and, for closed skins, its normal.
export interface AirCenter {
  slot: AtmosphereSlot;
  start: number;
  x: number;
  y: number;
  z: number;
  depth: number;
  nx: number;
  ny: number;
  nz: number;
}

// A stream as the painters read it. The shape stays compatible with the renderer's AirSlot.
export interface AtmosphereSlot {
  name: SlotName;
  air: boolean;
  step: number;
  version: number;
  count: number;
  extent: number;
  transparent: boolean;
  solid: boolean;
  indices: Uint16Array;
  centers: AirCenter[];
  centerCount: number;
  used: number;
  source?: WeatherStream | undefined;
  data?: Float32Array | undefined;
  revision?: number | undefined;
  closed?: boolean;
}

// A run of indices into one slot, drawn together.
export interface AtmosphereBatch { slot: AtmosphereSlot; base: number; index: number; count: number }

export interface AtmosphereFrame { slots: AtmosphereSlot[]; batches: AtmosphereBatch[]; sky: SkyFrame | null }
