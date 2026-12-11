import type { AxisView } from "../layout/index.ts";
import type { TileDraw, Vertices } from "./scene-frame.ts";
import { trafficInstanceFloats } from "./shader-chunks.ts";
import { TreeDraws, type InstanceFrame } from "./tree-draws.ts";

export interface TileProp {
  near: Vertices;
  far: Vertices;
  at: readonly [number, number, number];
  scale: number;
  yaw: number;
}

const NEAR_SCALE = 28;
const source = { stride: trafficInstanceFloats };

export class TileProps extends TreeDraws {
  private prior: readonly TileDraw[] = [];
  private detail = false;
  private batch: InstanceFrame | null = null;
  private eye = "";

  visible(tiles: readonly TileDraw[], view: AxisView) {
    const perspective = view.perspective, near = view.scale >= NEAR_SCALE;
    const eye = perspective ? [...perspective.eye, perspective.focal].join(",") : "";
    if (eye === this.eye && near === this.detail && tiles.length === this.prior.length &&
      tiles.every(({ tile }, index) => tile === this.prior[index]!.tile)) return this.draw(this.batch);
    this.prior = tiles;
    this.detail = near;
    this.eye = eye;
    let count = 0;
    for (const { tile } of tiles) count += tile.props.length;
    if (!count) {
      this.batch = null;
      return this.draw(null);
    }
    const instances = new Float32Array(count * trafficInstanceFloats);
    const groups = new Map<Vertices, number[]>();
    let index = 0;
    for (const { tile } of tiles) for (const prop of tile.props) {
      const [east, up, south] = prop.at;
      const close = perspective ? Math.hypot(east - perspective.eye[0]!, up - perspective.eye[1]!, south - perspective.eye[2]!) <
        perspective.focal / NEAR_SCALE : near;
      const model = close ? prop.near : prop.far;
      let group = groups.get(model);
      if (!group) groups.set(model, group = []);
      group.push(index);
      const offset = index++ * trafficInstanceFloats;
      instances.set(prop.at, offset);
      instances[offset + 3] = prop.scale;
      instances[offset + 4] = Math.cos(prop.yaw);
      instances[offset + 5] = Math.sin(prop.yaw);
      instances[offset + 24] = 1;
    }
    this.batch = { instances, source, groups: [...groups].map(([model, ids]) => ({ model, trees: Int32Array.from(ids) })) };
    return this.draw(this.batch);
  }

  override dispose(): void {
    this.prior = [];
    this.batch = null;
    super.dispose();
  }
}
