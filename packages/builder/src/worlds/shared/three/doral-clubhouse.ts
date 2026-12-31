// The surveyed golf wings join the arrival houses to the garden gallery. All dimensions in metres.
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, ShapeUtils, Vector2 } from "three";
import { WALL_ILLUMINATION } from "./doral-court-light.ts";
import { DORAL_FILM_GLSL, doralNight } from "./doral-film-tone.ts";

type Corner = readonly [x: number, z: number];
type Point = readonly [x: number, y: number, z: number];

const plaster = new Color(0xeee7d7), trim = new Color(0xfffbef), ledge = new Color(0xbab4a6);
const panes = [0x303d42, 0x52636c, 0x414d50, 0x253035].map(value => new Color(value));
const wood = new Color(0x554331), tiles = new Color(0xbb6443), membrane = new Color(0xb5b0a7);

export function clubhouseShell(): Mesh<BufferGeometry, MeshBasicMaterial> {
  const pos: number[] = [], rgb: number[] = [], lights: number[] = [];
  function face(points: readonly Point[], paint: Color, shade: number, lamp = 0): void {
    for (const i of points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      pos.push(...points[i]!);
      rgb.push(paint.r * shade, paint.g * shade, paint.b * shade);
      lights.push(lamp);
    }
  }

  function wing(outline: readonly Corner[], base: number, top: number, floors: number, tile = false, pilasters = false): void {
    const plan = outline.map(([x, z]) => new Vector2(x, z));
    if (ShapeUtils.isClockWise(plan)) plan.reverse();
    const roof = tile ? tiles : membrane;
    for (const tri of ShapeUtils.triangulateShape([...plan], [])) {
      face(tri.map(i => [plan[i]!.x, top, plan[i]!.y]), roof, 0.9);
    }
    for (let i = 0; i < plan.length; i++) {
      const a = plan[i]!, b = plan[(i + 1) % plan.length]!, run = a.distanceTo(b);
      const dx = (b.x - a.x) / run, dz = (b.y - a.y) / run;
      const shade = .61 + .38 * Math.max(0, .86 * dz - .51 * dx);
      const point = (s: number, h: number, d: number): Point => [a.x + s * dx + d * dz, h, a.y + s * dz - d * dx];
      function panel(start: number, end: number, lo: number, hi: number, depth: number, paint: Color, tint = 1, light = 0): void {
        face([point(start, lo, depth), point(end, lo, depth), point(end, hi, depth), point(start, hi, depth)], paint, shade * tint, light);
      }
      function sill(l: number, r: number, y: number, h: number, depth: number, paint: Color): void {
        panel(l, r, y - .11, y, .012, ledge, .67);
        panel(l, r, y, y + h, depth, paint);
        face([point(l, y + h, depth), point(r, y + h, depth), point(r, y + h, 0), point(l, y + h, 0)], paint, .9);
      }
      panel(0, run, base, top, 0, plaster);
      sill(0, run, base + .13, .22, .08, ledge);
      sill(-.09, run + .09, top - .38, .21, .19, trim);
      panel(-.1, run + .1, top - .17, top, .21, roof);
      const pitch = (top - base - .32) / floors, count = Math.round(run / 3.64);
      if (run < 2.45) continue;
      if (pilasters) for (let j = 0; j <= count; j += 2) {
        const s = .25 + (run - .5) * j / count;
        panel(s - .24, s + .24, base + .35, top - .38, .11, trim);
        sill(s - .31, s + .31, top - .62, .18, .16, trim);
      }
      for (let k = 0; k < floors; k++) {
        const y = base + k * pitch;
        if (k) sill(0, run, y, .13, .095, trim);
        for (let j = 0; j < count; j++) {
          const s = run * (j + .5) / count, seed = i * 31 + k * 23 + j * 7;
          const door = base < 0 && !k && j === Math.floor(count / 2) && count >= 3;
          const l = s - (door ? .96 : .76), r = 2 * s - l, lo = door ? .04 : y + .88, hi = y + pitch - .62;
          panel(l - .14, r + .14, lo - .08, hi + .14, .022, trim);
          panel(l, r, lo, hi, .03, panes[seed % 4]!, .95, seed % 3 === 2 || door ? 1 : 0);
          panel(l, r, hi - .085, hi, .035, wood);
          panel(s - .036, s + .036, lo, hi, .05, door ? wood : trim);
          panel(l, r, hi - .51, hi - .46, .06, trim);
          if (door) panel(l, r, .08, .55, .058, wood);
          sill(l - .16, r + .16, lo - .09, .09, door ? .46 : .17, trim);
        }
      }
    }
  }
  wing([[-98, -17], [-81, -17], [-81, 26], [-47.4, 26], [-47.4, 51.1],
    [-99, 51.1], [-108, 42], [-115, 35], [-98, 16]], -.16, 7.72, 2);
  wing([[-101, 28], [-82, 45], [-109, 69], [-128, 52]], -.15, 8.11, 2);
  wing([[-130, 43], [-100, 70], [-113, 83], [-141, 56]], -.18, 7.84, 2, true);
  // A continuous drum inside the ornamental front arc supports the entire round cornice.
  // The colonnade returns behind its end piers, including the stepped plinth.
  for (const end of [-1, 1]) {
    const x = -73.2 + end * 26.65, inner = x - end * 2.75;
    wing([[x, 50.8], [x, 58.28], [inner, 58.28], [inner, 50.8]], -.14, 7.83, 2);
  }
  // The high hall meets the low west gallery. Its corner positions are measured
  // on the base of the building, below the projecting cornice.
  wing([[-79.18, -1.6], [-63.04, -13.49], [-34.12, 26.13], [-50.56, 38.02]], -.15, 13.31, 3, false, true);
  wing([[-83, -5], [-76, -5], [-68.5, 10.3], [-83, 10.3]], -.16, 7.72, 2);
  function circle(radius: number): Corner[] {
    return Array.from({ length: 28 }, (_, i) => {
      const angle = i * Math.PI / 14;
      return [-73.2 + radius * Math.cos(angle), 45.418 + radius * Math.sin(angle)];
    });
  }
  wing(circle(12.62), -.14, 7.7, 2);
  wing(circle(14.31), 7.64, 12.21, 1);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  geometry.setAttribute("lamp", new Float32BufferAttribute(lights, 1));
  const mat = new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, toneMapped: false });
  mat.onBeforeCompile = shader => {
    shader.uniforms["uDoralNight"] = doralNight;
    shader.vertexShader = "attribute float lamp; varying float vRoom; varying vec3 vWing;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoom = lamp; vWing = position;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vRoom; varying vec3 vWing;\n" + DORAL_FILM_GLSL + WALL_ILLUMINATION)
      .replace("#include <colorspace_fragment>", `
        gl_FragColor.rgb = mix(gl_FragColor.rgb, nightWall(gl_FragColor.rgb), smoothstep(.08, .99, uDoralNight));
        vec3 postM = vec3(abs(vWing.x + 73.2) - 7.303, vWing.y - 3.42, vWing.z - 61.697);
        float pool = .11 * (1. - smoothstep(.8, 8.5, length(postM)));
        gl_FragColor.rgb += (vRoom * .37 + pool) * vec3(1., .576, .24) * smoothstep(.3, .93, uDoralNight);
        gl_FragColor.rgb = doralFilmInput(sRGBTransferOETF(gl_FragColor).rgb);`);
  };
  return new Mesh(geometry, mat);
}
