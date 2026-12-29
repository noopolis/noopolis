import type { MapTile, Resident } from "./map-tile.ts";

// The crossfade between a map's levels of detail (map-tiles.ts), so a zoom never pops. A tile that leaves the drawing
// for a level-of-detail reason (its level's zoom range ended, or a finer or coarser tile took its place in view)
// keeps drawing while it fades out, and a tile that comes in for such a reason fades in; a tile that only enters or
// leaves the view does neither, and neither does a tile of a `late` level that is built after it came into view
// (the first map draws at once). A fade is a screen-door dither (lodDiscard in shader-chunks.ts): a tile drawn at a
// share s keeps s of every 4 by 4 pixels, one fading in the first ones and one fading out the last, so two tiles
// trading places over the same ground (their shares adding to one) never draw the same pixel and never blend.
// The dither's steps: a share is drawn as a whole number of the 16 pixels of a 4 by 4 block.
export const FADE_STEPS = 16;

interface Fading<T> { tile: T; shown: number; rising: boolean }

// What one frame of tiles knows: what it draws and what was in view of each level it looked at, by key.
export interface FadeInput<T> {
  drawn: ReadonlyMap<number, T>;
  seen: ReadonlySet<number>;
  levels: ReadonlySet<number>;
}

// Generic over the tile, so it needs nothing of map-tiles.ts.
export class TileFades<T> {
  private readonly fading = new Map<number, Fading<T>>();
  private last: FadeInput<T> | null = null;
  private time: number | undefined;

  private readonly ms: number;
  private readonly level: (key: number) => number;
  private readonly late: boolean[];

  // `ms` is a whole fade; `level` is the level a key is of. A level drawn from the first zoom with no stand-in is the
  // first map: it is `late`, and its tiles built late show at once.
  constructor(ms: number, level: (key: number) => number, levels: readonly { from: number; standIn?: number }[]) {
    [this.ms, this.level] = [ms, level];
    this.late = levels.map((each) => each.from <= 0 && each.standIn === undefined);
  }

  // True while a tile is still fading: draw again.
  get busy(): boolean {
    return this.fading.size > 0;
  }

  // Steps the fades to `now`. `keep` marks a held tile used and gives it (undefined once dropped). Returns each fading
  // tile's share for lodFade: s in (0, 1] fading in, -s fading out, and 0 for a tile to leave out this frame. The tiles
  // fading out are added to `tiles`.
  frame(now: number, input: FadeInput<T>, tiles: Set<T>, keep: (key: number) => T | undefined): Map<T, number> {
    // After a stall, resume the dissolve instead of skipping most of it in one paint.
    const last = this.last, step = this.time === undefined ? 0 : Math.min(2 / FADE_STEPS, Math.max(0, now - this.time) / this.ms);
    this.last = input;
    this.time = now;
    const shares = new Map<T, number>();
    // The first frame (or the first after a clear) shows what it has at once.
    if (!last) return shares;
    for (const [key, tile] of last.drawn) {
      if (input.drawn.has(key)) continue;
      const fading = this.fading.get(key);
      if (fading) fading.rising = false;
      else if (!input.levels.has(this.level(key)) || input.seen.has(key)) this.fading.set(key, { tile, shown: 1, rising: false });
    }
    for (const [key, tile] of input.drawn) {
      if (last.drawn.has(key)) continue;
      const fading = this.fading.get(key);
      const level = this.level(key);
      if (fading) fading.rising = true;
      else if (!last.levels.has(level) || last.seen.has(key) && !this.late[level]) this.fading.set(key, { tile, shown: 0, rising: true });
    }
    for (const [key, fading] of this.fading) {
      fading.shown = Math.min(1, Math.max(0, fading.shown + (fading.rising ? step : -step)));
      const held = keep(key);
      if (!held || fading.shown >= 1 && fading.rising || fading.shown <= 0 && !fading.rising) {
        this.fading.delete(key);
        continue;
      }
      if (!fading.rising) tiles.add(held);
      const share = Math.round(fading.shown * FADE_STEPS) / FADE_STEPS;
      shares.set(held, fading.rising ? share : -share);
    }
    return shares;
  }

  clear(): void {
    this.fading.clear();
    this.last = null;
    this.time = undefined;
  }
}

// A roof survey replaces a tile at the same level. Keep its old buffers until the two
// complementary masks have exchanged all pixels, or until the camera leaves the tile.
export class TileReplacements {
  private entries: { key: number; old: Resident; previous: MapTile | undefined; start?: number }[] = [];
  surveyed = false;

  retain(key: number, old: Resident, previous: MapTile | undefined): void {
    this.entries.push({ key, old, previous });
  }

  frame(now: number, drawn: ReadonlyMap<number, MapTile>, tiles: Set<MapTile>, fades: Map<MapTile, number> | undefined, released: MapTile[]): boolean {
    if (!this.entries.length) return false;
    this.entries = this.entries.filter(entry => {
      const current = drawn.get(entry.key), old = entry.previous;
      if (old && current === old) return true;
      if (this.surveyed && current && old && fades && !fades.has(current)) {
        entry.start ??= now;
        const share = Math.round((now - entry.start) / 250 * FADE_STEPS) / FADE_STEPS;
        if (share < 1) {
          tiles.add(old);
          fades.set(old, share - 1);
          fades.set(current, share);
          return true;
        }
      }
      entry.old.release(released);
      return false;
    });
    return this.entries.length > 0;
  }

  clear(released: MapTile[]): void {
    for (const { old } of this.entries) old.release(released);
    this.entries.length = 0;
  }
}
