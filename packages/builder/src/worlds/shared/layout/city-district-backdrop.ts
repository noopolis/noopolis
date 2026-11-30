import type { Point, ScreenPoint, Vec3 } from "./scene-camera.ts";

export interface Rect { left: number; top: number; right: number; bottom: number }

export type Pixels = Uint8ClampedArray | Uint8Array | Float32Array;
// One buffer the painter keeps twice: the clean backdrop and the live frame. `blank` makes an empty one.
export interface Surface { base: Pixels; live: Pixels; channels: number; blank(length: number): Pixels }

// The hovered district: its centre and half extents, and the title's screen box.
export interface DistrictMark {
  center: Point;
  half: readonly number[];
  title?: { x: number; y: number; width: number; height: number } | undefined;
}

interface Saved { mark: DistrictMark; rect: Rect | null; tiles: Pixels[] }

// The software painter bakes the current district into its street backdrop.
// Keep just the previous footprint's clean pixels to undo a hover, including
// their original depth. Moving traffic then costs the same as on an unlit map.
export function districtBackdrop(): {
  readonly current: DistrictMark | null;
  reset(): void;
  update(mark: DistrictMark | null, cam: { scale: number; right: Vec3; down: Vec3; project(point: Point): ScreenPoint }, ratio: number,
    width: number, height: number, surfaces: readonly Surface[], paint: () => void): Rect[];
} {
  let saved: Saved | null | undefined;
  return {
    get current() { return saved?.mark || null; },
    reset() { saved=null; },
    update(mark,cam,ratio,width,height,surfaces,paint) {
      if ((saved?.mark || null) === mark) return [];
      const dirty: Rect[]=[];
      if (saved?.rect) {
        const { rect, tiles }=saved;
        surfaces.forEach(({base,live,channels},i) => {
          const tile=tiles[i];
          if (!tile) return;
          const row=(rect.right-rect.left)*channels;
          for (let y=rect.top; y<rect.bottom; y++) {
            const at=(y*width+rect.left)*channels, start=(y-rect.top)*row;
            const slice=tile.subarray(start,start+row);
            base.set(slice,at); live.set(slice,at);
          }
        });
        dirty.push(rect);
      }
      saved=null;
      if (!mark) return dirty;
      const p=cam.project(mark.center);
      const reach=(axis: Vec3): number => axis.reduce((sum,v,k) => sum+Math.abs(v)*(mark.half[k] ?? 0),0)*cam.scale;
      const rx=reach(cam.right), ry=reach(cam.down), t=mark.title;
      const rect: Rect={ left:Math.max(0,Math.floor(Math.min(p.x-rx,t ? t.x-t.width/2 : Infinity)*ratio)-1),
        right:Math.min(width,Math.ceil(Math.max(p.x+rx,t ? t.x+t.width/2 : -Infinity)*ratio)+1),
        top:Math.max(0,Math.floor(Math.min(p.y-ry,t ? t.y-t.height/2 : Infinity)*ratio)-1),
        bottom:Math.min(height,Math.ceil(Math.max(p.y+ry,t ? t.y+t.height/2 : -Infinity)*ratio)+1) };
      const tiles: Pixels[]=[];
      saved={mark,rect:null,tiles};
      if (rect.left>=rect.right || rect.top>=rect.bottom) return dirty;
      saved.rect=rect;
      paint();
      for (const {base,live,channels,blank} of surfaces) {
        const stride=(rect.right-rect.left)*channels;
        const tile=blank(stride*(rect.bottom-rect.top));
        for (let y=rect.top; y<rect.bottom; y++) {
          const at=(y*width+rect.left)*channels;
          tile.set(base.subarray(at,at+stride),(y-rect.top)*stride);
          base.set(live.subarray(at,at+stride),at);
        }
        tiles.push(tile);
      }
      dirty.push(rect);
      return dirty;
    },
  };
}
