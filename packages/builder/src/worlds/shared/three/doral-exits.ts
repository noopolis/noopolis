// The two recessed exits of the plenary hall, in metres relative to its centre.
import { BoxGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import { joined } from "./doral-shapes.ts";

export function hallExits(): Mesh {
  const parts: BoxGeometry[] = [];
  for (const west of [false, true]) {
    const half = west ? .71 : .95, height = west ? 2.01 : 2.28;
    // Local positive z faces the room. Keep the threshold clear on both sides.
    function box(x: number, y: number, z: number, w: number, h: number, d: number, paint: string) {
      const shape = new BoxGeometry(w, h, d).translate(x, y, z);
      const color = new Color(paint);
      const colors = new Float32BufferAttribute(new Float32Array(shape.attributes["position"]!.count * 3), 3);
      for (let i = 0; i < colors.count; i++) {
        const shade = .84 + .16 * shape.attributes["normal"]!.getZ(i);
        colors.setXYZ(i, color.r * shade, color.g * shade, color.b * shade);
      }
      shape.setAttribute("color", colors);
      if (west) shape.rotateY(Math.PI / 2).translate(-11.38, 0, 0);
      else shape.rotateY(Math.PI).translate(0, 0, 7.18);
      parts.push(shape);
    }
    box(0, height / 2, -.06, 2 * half + .12, height, .08, "#392420");
    for (const sign of [-1, 1]) {
      const x = sign * half / 2;
      box(x, height / 2, 0, half - .012, height - .015, .048, "#724637");
      for (const y of [.46, height * .74]) {
        const tall = y < 1 ? .66 : height * .38;
        box(x, y, .028, half - .16, tall, .018, "#a27150");
        box(x, y, .039, half - .195, tall - .04, .01, "#58322c");
      }
      box(x, 1, .05, half - .08, .11, .04, "#493732");
      box(x, 1, .09, half - .14, .06, .045, "#dfb979");
      box(x, .054, .03, half - .05, .09, .015, "#ab8151");
    }
    // Light box and block letters on the lintel.
    const top = height + .27, front = .49;
    box(0, top, front, .59, .208, .062, "#106441");
    const letters = ["111100110100111", "101101010101101", "111010010010111", "111010010010010"];
    letters.forEach((bits, i) => {
      for (let k = 0; k < bits.length; k++) if (bits[k] === "1")
        box((i - 1.5) * .12 + (k % 3 - 1) * .027, top + (2 - Math.floor(k / 3)) * .028, front + .034, .027, .028, .006, "#fcfff4");
    });
  }
  const doors = new Mesh(joined(parts), new MeshBasicMaterial({ vertexColors: true }));
  doors.name = "Plenary double doors and exit signs";
  return doors;
}

/** Tile the entire floor visible through the glazed foyer, up to the rear wall of the ballroom. */
export function foyerFloor(): Mesh {
  const tiles: BoxGeometry[] = [];
  for (const [left, right, start, end] of [[29.5, 93.6, 170.4, 181.9], [29.8, 91.7, 181.9, 188.2],
    [11, 103.8, 188.2, 253.8], [91.7, 109.7, 185.3, 188.2], [103.8, 109.7, 188.2, 240]] as const) {
    for (let x = left; x < right; x += 2.4) {
      const w = Math.min(2.4, right - x);
      const tile = new BoxGeometry(w, .08, end - start).translate(x + w / 2, .006, (start + end) / 2);
      const ink = new Color(Math.round((x - left) / 2.4) % 2 ? 0xb9a893 : 0xb4a38e);
      const colors = new Float32BufferAttribute(new Float32Array(tile.getAttribute("position").count * 3), 3);
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, ink.r, ink.g, ink.b);
      tile.setAttribute("color", colors);
      tiles.push(tile);
    }
  }
  return new Mesh(joined(tiles), new MeshBasicMaterial({ vertexColors: true }));
}
