import type { SceneFrame, TileDraw, TileStats } from "../three/index.ts";

function sameTiles(a: readonly TileDraw[] = [], b: readonly TileDraw[] = []): boolean {
  return a.length === b.length && a.every(({ tile, fade }, i) => tile === b[i]?.tile && fade === b[i]?.fade);
}

// While a stationary phone builds the first tiles, multiple slices can pass without
// a single change on screen. Only the renderer can rest. The tile queue, clock and
// upload checks still run, and the first live frame always replaces the still.
export class OpeningPaint {
  private last: SceneFrame | undefined;

  private uploading = false;
  private skipped = 0;

  draw(frame: SceneFrame | undefined, uploading = false): boolean {
    const last = this.last, map = frame?.backdrop;
    if (!frame || !map || map.released.length || map.ghosts || map.hidden?.size || map.trees || map.photoFacades ||
        frame.dots || frame.people || frame.landmarkModels?.length || frame.districts?.highlight) {
      this.last = undefined;
      this.skipped = 0;
      return true;
    }
    this.last = frame;
    // Pending includes background downloads. Repaint on either edge and keep
    // renderer-driven uploads advancing even while a download is in flight.
    const prior = last?.backdrop, changed = this.uploading !== uploading;
    this.uploading = uploading;
    if (changed || (uploading && this.skipped >= 2) || !last || !prior || last.view !== frame.view || last.ratio !== frame.ratio || last.base?.vertices !== frame.base?.vertices ||
      prior.light !== map.light || prior.horizon !== map.horizon || !sameTiles(prior.tiles, map.tiles) || !sameTiles(prior.shadowTiles, map.shadowTiles)) {
      this.skipped = 0;
      return true;
    }
    this.skipped++;
    return false;
  }
}

// Combine backdrop tile stats with renderer upload state; a synchronous upload clears asyncOnly even when backdrop work is async.
export function mergeUploadTileStats(stats: TileStats | null, uploading: boolean, uploadingAsyncOnly: boolean): TileStats | null {
  if (!stats || !uploading) return stats;
  const asyncOnly = (stats.pending === 0 || !!stats.asyncOnly) && uploadingAsyncOnly;
  return { ...stats, pending: stats.pending + 1, asyncOnly };
}
