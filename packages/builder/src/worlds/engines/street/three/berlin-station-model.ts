// What the city code knows of an authored station model of Berlin (Detailed look only). The tiles keep a plain station of
// the same shapes for far away and for a file that does not come; the view leaves that out while the model stands.
import type { Point2 } from "../../../shared/layout/index.ts";
import type { MapBuilding, MapCover } from "../layout/city-map-data.ts";
import type { Point3 } from "./city-backdrop-sink.ts";

export interface StationModel {
  /** Who the model belongs to, among the models of a frame, and its file. */
  owner: string;
  file: string;
  /** The tile span keys of what it stands in for. */
  keys: readonly number[];
  /** The station's own frame: metres along it and across it, and back with the height over the rails. */
  frame: (at: Point2) => Point2;
  point: (u: number, v: number, height: number) => Point3;
  yaw: number;
  /** How far its platforms and tracks reach along the station and across it, in metres. */
  reach: { west: number; east: number; north: number; south: number };
  platform: (cover: MapCover) => boolean;
  building: (building: MapBuilding) => boolean;
  /** Between the ground floor walls of the model, which hide what carries the tracks there. */
  base: (u: number, v: number) => boolean;
  /** Under its roof. */
  roof: (u: number, v: number) => boolean;
}

/** The span keys of the model with this number: past those of the Hauptbahnhof. */
export const modelKeys = (number: number): readonly number[] => Array.from({ length: 32 }, (_, i) => 2 ** 30 + 32 * number + i);

/** The middle of a map cover's box. */
export const coverMiddle = ({ box }: MapCover): Point2 => [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2];
