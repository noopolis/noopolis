// Shared types for streamed real-photo building facades (Detailed look only).
// Pure data interfaces: no three.js and no DOM imports.

export interface PhotoFacadeAtlasEntry {
  readonly id: string;
  readonly box: readonly [number, number, number, number];
  readonly file: string;
  readonly phoneFile: string;
  readonly width: number;
  readonly height: number;
}

export interface PhotoFacadeEdge {
  readonly b: number;
  readonly e: number;
  readonly z: string;
  readonly uv: readonly [number, number, number, number];
  readonly h: number;
  readonly flip: boolean;
  readonly rgb: readonly [number, number, number];
  readonly trim: readonly [number, number, number];
  readonly gable: readonly number[];
  readonly wins: readonly (readonly [number, number, number, number, number])[];
  /** Optional hybrid vertical resolution split [heightM, vFrac] (e.g. 64 px/m below 8 m, 34 px/m above 8 m). */
  readonly splitH?: readonly [number, number];
}

export interface PhotoFacadesManifest {
  readonly version: 1;
  readonly city: string;
  readonly attribution: string;
  readonly atlases: readonly PhotoFacadeAtlasEntry[];
  readonly edges: readonly PhotoFacadeEdge[];
  readonly colors: Readonly<Record<string, readonly [number, number, number]>>;
}

export interface PhotoFacadeChunk {
  readonly zone: string;
  /** The houses these walls belong to, each with its vertices from and to: they take the place of the built ones once the zone's picture is there. */
  readonly spans: ReadonlyMap<number, readonly [number, number]>;
  /** Walls without a picture of their own: gable caps, sides and backs. */
  readonly plain?: boolean;
  readonly vertices: Float32Array;
}

export interface PhotoFacadeAtlasSpec {
  readonly city: string;
  readonly baseUrl: string;
  readonly atlases: ReadonlyMap<string, PhotoFacadeAtlasEntry>;
}
