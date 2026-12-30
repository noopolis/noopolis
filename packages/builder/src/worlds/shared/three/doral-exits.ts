// The two recessed exits of the plenary hall, in metres relative to its centre.
import { BoxGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial } from "three";
import { doralNight } from "./doral-film-tone.ts";
import { joined } from "./doral-shapes.ts";

function painted(x: number, y: number, z: number, w: number, h: number, d: number, paint: string): BoxGeometry {
  const shape = new BoxGeometry(w, h, d).translate(x, y, z);
  const color = new Color(paint);
  const colors = new Float32BufferAttribute(new Float32Array(shape.attributes["position"]!.count * 3), 3);
  for (let i = 0; i < colors.count; i++) {
    const shade = .84 + .16 * shape.attributes["normal"]!.getZ(i);
    colors.setXYZ(i, color.r * shade, color.g * shade, color.b * shade);
  }
  shape.setAttribute("color", colors);
  return shape;
}

export function hallExits(): Mesh {
  const parts: BoxGeometry[] = [];
  for (const west of [false, true]) {
    const half = west ? .71 : .95, height = west ? 2.01 : 2.28;
    // Local positive z faces the room. Keep the threshold clear on both sides.
    function box(x: number, y: number, z: number, w: number, h: number, d: number, paint: string) {
      const shape = painted(x, y, z, w, h, d, paint);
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

/** Close the floor visible through the glazed foyer, up to the rear wall of the ballroom. */
export function foyerFloor(): Mesh {
  const tiles: BoxGeometry[] = [];
  for (const [left, right, start, end] of [[29.5, 93.6, 170.4, 181.9], [29.8, 91.7, 181.9, 188.2],
    [11, 103.8, 188.2, 253.8], [91.7, 109.7, 185.3, 188.2], [103.8, 109.7, 188.2, 240]] as const) {
    for (const [y, paint] of [[.006, "#70524b"], [4.63, "#e1d8c8"]] as const)
      tiles.push(painted((left + right) / 2, y, (start + end) / 2, right - left, .08, end - start, paint));
  }
  // The outside face of the room must stop the sightline across it, also before the interior has loaded.
  const x = 60.88, z = 206.54;
  for (const [turn, span, offset, door] of [
    [Math.PI, 22.2, 6.9, 0], [0, 22.2, 6.9, 1.9],
    [-Math.PI / 2, 13.8, 11.1, 1.42], [Math.PI / 2, 13.8, 11.1, 0],
  ] as const) {
    const strip = (u: number, y: number, delta: number, w: number, h: number, d: number, tint: string) =>
      tiles.push(painted(u, y, offset + delta, w, h, d, tint).rotateY(turn).translate(x, 0, z));
    strip(0, 3.82, -.09, span, 7.64, .18, "#cebfad");
    for (const [y, h, shade] of [[.135, .18, "#634036"], [.79, 1.13, "#9d7561"], [1.4, .11, "#755043"],
      [1.48, .045, "#c7a576"], [3.65, .18, "#f5e6d1"], [3.82, .16, "#bba78e"]] as const)
      strip(0, y, .018, span, h, .04, shade);
    const bays = span > 20 ? 8 : 5, step = span / bays;
    for (let i = 0; i <= bays; i++) {
      const u = i * step - span / 2;
      strip(u, 1.87, .058, .22, 3.65, .12, "#e1cdb8");
      strip(u, 3.5, .082, .32, .06, .16, "#c59961");
      strip(u, 2.26, .136, .14, .42, .052, "#926846");
      strip(u, 2.26, .18, .115, .34, .05, "#fffceb");
    }
    if (door) {
      const h = door > 1.5 ? 2.28 : 2.01;
      strip(0, h / 2, .08, door + .26, h + .14, .08, "#533328");
      for (const side of [-1, 1]) {
        strip(door * side / 4, h / 2, .14, door / 2 - .02, h, .04, "#804931");
        strip(side * .10, 1, .2, .04, .38, .08, "#cba36c");
      }
    }
  }
  const finish = new MeshBasicMaterial({ vertexColors: true });
  finish.onBeforeCompile = shader => {
    shader.uniforms["uEvening"] = doralNight;
    shader.vertexShader = "varying vec3 vLobby;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvLobby = position;");
    shader.fragmentShader = "varying vec3 vLobby; uniform float uEvening;\n" + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec2 panel = fract((vLobby.xz - vec2(60.88, 192.0)) / 3.6 + 0.5) - 0.5;
      float radius = length(panel) * 3.6;
      float lamp = exp(-radius * radius * 0.55);
      float rim = max(abs(panel.x), abs(panel.y));
      float night = smoothstep(0.1, 0.88, uEvening);
      vec3 warm = vec3(1.0, 0.81, 0.62);
      diffuseColor.rgb *= mix(vec3(0.68), warm * 0.15, night) + warm * lamp * 0.28;
      if (vLobby.y > 4.55) {
        diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(0.486, 0.497, rim);
        diffuseColor.rgb += warm * ((1.0 - smoothstep(0.08, 0.13, radius)) * 1.4 + 0.20 * exp(-radius * 2.5));
      } else if (vLobby.y < 0.06) {
        vec2 weave = sin(vLobby.xz * 10.472);
        diffuseColor.rgb *= 0.84 + 0.16 * weave.x * weave.y;
        diffuseColor.rgb += vec3(0.022, 0.016, 0.008) * smoothstep(0.94, 1.0, abs(weave.x * weave.y));
      }`);
  };
  return new Mesh(joined(tiles), finish);
}
