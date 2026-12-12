import { describe, expect, it } from "vitest";
import { eyeCamera, sceneCamera, type AxisView } from "../layout/index.ts";
import { eyeTileDistance, EyeTiles, parallelDistance, type TileBox } from "./map-tiles-view.ts";

const floor = -2, ceiling = 22;
function reference(view: AxisView, box: TileBox): number | undefined {
  const { right, down, front, perspective: p } = view;
  const [ex = 0, ey = 0, ez = 0] = p?.eye ?? [];
  let outside = 63, nearest = Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const a of [box[0], box[1]]) for (const b of [box[2], box[3]]) for (const h of [floor, ceiling]) {
    const x = a-ex, z = b-ez, y = h-ey;
    const px = x*right[0] + y*right[1] + z*right[2], py = x*down[0] + y*down[1] + z*down[2];
    if (p) {
      const t = -(x*front[0] + y*front[1] + z*front[2]);
      const w = view.w/(2*p.focal)*t, v = view.h/(2*p.focal)*t;
      outside &= (t < p.near ? 1 : 0) | (t > p.far ? 2 : 0) | (px < -w ? 4 : 0) | (px > w ? 8 : 0)
        | (py < -v ? 16 : 0) | (py > v ? 32 : 0);
      nearest = Math.min(nearest, Math.max(p.near,t));
    } else {
      const sx = view.ox + px*view.scale, sy = view.oy + py*view.scale;
      x0 = Math.min(x0,sx); x1 = Math.max(x1,sx); y0 = Math.min(y0,sy); y1 = Math.max(y1,sy);
    }
  }
  if (p) return outside ? undefined : nearest;
  if (x1 < 0 || x0 > view.w || y1 < 0 || y0 > view.h) return undefined;
  return Math.hypot((x0+x1)/2-view.w/2,(y0+y1)/2-view.h/2);
}

describe("tile and tree frusta", () => {
  it("matches all eight corners, including overhangs, empty cells and ties", () => {
    const boxes = Array.from({ length: 41*12 }, (_,i): TileBox | null => {
      const x = (i%41-20)*15, z = (Math.floor(i/41)-6)*25;
      return i%7 ? [x,x+(i%13 ? 15 : 150),z,z+25] : null;
    });
    const grid = new EyeTiles(0,41,12,i => boxes[i]!);
    for (let i = 0; i < 16; i++) {
      const yaw = i*Math.PI/8, tilt = (i%5-1)*.18;
      const eye = eyeCamera([3,1,6],yaw,tilt,65,800,540);
      const ortho = sceneCamera([-100,100,-100,100],20,{ yaw,tilt,zoom: 1.8,orbitPan: { x: 0,y: 0 } },800,540);
      const found: [number,number][] = [];
      const actual: (number | undefined)[] = [], expected: (number | undefined)[] = [];
      boxes.forEach((box,k) => {
        if (!box) return;
        const t = reference(eye,box);
        if (t !== undefined && eye.perspective!.focal/t >= 3) found.push([k,t]);
        expected.push(t,reference(ortho,box));
        actual.push(eyeTileDistance(eye,box,floor,ceiling),parallelDistance(ortho,box,floor,ceiling,true));
      });
      expect(actual).toEqual(expected);
      expect(grid.visible(eye,floor,ceiling,3)).toEqual(found.sort((a,b) => a[1]-b[1]).map(([k]) => k));
    }
  });
});
