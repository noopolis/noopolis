import { expect, test } from "vitest";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { groundDetailedFragmentShader } from "../../../shared/three/index.ts";
import { settChunk } from "./berlin-setts.ts";

// Measure the actual stone shader under a flat sky. A half-stone shift moves the cross-joint frequency by half a
// course. The diagonal has two oblique peaks, a plain grid two axial peaks. No lighting or scene fixtures needed.
test("Berlin granite has broken joints, a half bond or diagonal courses, and loses detail at distance", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async () => {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    const hash = groundDetailedFragmentShader.slice(groundDetailedFragmentShader.indexOf("float hash(vec2"), groundDetailedFragmentShader.indexOf("float joint("));
    const result = await page.evaluate((source) => {
      const n = 512, canvas = document.createElement("canvas");
      canvas.width = canvas.height = n;
      const gl = canvas.getContext("webgl2")!, program = gl.createProgram()!;
      const attach = (type: number, body: string) => {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, "#version 300 es\nprecision highp float;\nprecision highp int;\n" + body);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "compile");
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      };
      attach(gl.VERTEX_SHADER, "void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}");
      attach(gl.FRAGMENT_SHADER, source + `
        uniform float shift;
        uniform float pixel;
        uniform bool diagonal;
        out vec4 rgba;
        void main(){
          vec2 tilt;float rough;
          vec2 p=gl_FragCoord.xy*vec2(.004,diagonal&&pixel>.1?pixel:.004)+vec2(shift,0.);
          vec3 c=settCourses(vec3(.4),p,diagonal?vec2(.105,.113):vec2(.235,.29),diagonal?vec2(.70710678):vec2(1.,0.),false,pixel,.5,.5,.5,tilt,rough);
          rgba=vec4(c.r,tilt*.5+.5,rough);
        }`);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
      gl.useProgram(program);
      const draw = (diagonal: boolean, shift: number, pixel: number) => {
        gl.uniform1i(gl.getUniformLocation(program, "diagonal"), +diagonal);
        gl.uniform1f(gl.getUniformLocation(program, "shift"), shift);
        gl.uniform1f(gl.getUniformLocation(program, "pixel"), pixel);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const data = new Uint8Array(4 * n * n);
        gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const power = (pixels: Uint8Array, x: number, y: number) => {
        let c = 0, s = 0;
        for (let i = 0; i < n * n; i++) {
          const t = 2 * Math.PI * .004 * ((i % n) * x + Math.floor(i / n) * y), v = pixels[i * 4]! - 90;
          c += v * Math.cos(t);
          s += v * Math.sin(t);
        }
        return Math.hypot(c, s) / (n * n);
      };
      const big = draw(false, 0, .004), small = draw(true, 0, .004), far = draw(false, 0, .22);
      const colors = (data: Uint8Array, channel: number) => new Set(data.filter((_, i) => i % 4 === channel)).size;
      const u = 1 / .235, v = 1 / .29, d = Math.SQRT1_2 / .105;
      let repeat = 0;
      for (const metres of [2, 4, 8, 16, 30]) {
        const next = draw(false, metres, .004);
        repeat = Math.max(repeat, big.filter((value, i) => i % 4 === 0 && value === next[i]).length / (n * n));
      }
      // At a shallow angle one pixel spans 18 cm along the street but just 4 mm across it.
      // Keep broad courses. A 1 mm camera move must not make their edges flash.
      const mid = draw(true, 0, .18), moved = draw(true, .001, .18), horizon = draw(true, 0, .90);
      // At 14 cm one of the oblique frequencies is still below the pixel limit. Its pitch stays the same.
      const oblique = draw(true, 0, .14), cross = Math.SQRT1_2 / .113;
      const pitch = power(oblique, -cross - .5 * d, (cross - .5 * d) * .14 / .004);
      let flicker = 0;
      for (let i = 0; i < mid.length; i += 4) flicker = Math.max(flicker, Math.abs(mid[i]! - moved[i]!));
      gl.deleteProgram(program);
      return {
        flicker, pitch, midTones: colors(mid, 0), horizonTones: colors(horizon, 0),
        course: power(big, u, 0), stagger: power(big, u / 2, v), straight: power(big, 0, v),
        diagonal: power(small, d, d), grid: power(small, 0, 1 / .105),
        repeat, tones: colors(big, 0), slopes: colors(big, 1), roughness: colors(big, 3), farSlopes: colors(far, 1), farJoint: power(far, u, 0),
      };
    }, hash + settChunk);
    expect(result.pitch).toBeGreaterThan(.5);
    expect(result.midTones).toBeGreaterThan(result.horizonTones + 10);
    expect(result.flicker).toBeLessThan(4);
    expect(result.stagger).toBeGreaterThan(result.straight * 2);
    expect(result.diagonal).toBeGreaterThan(result.grid * 2);
    expect(result.course).toBeGreaterThan(1);
    expect(result.repeat).toBeLessThan(.10);
    expect(result.tones).toBeGreaterThan(60);
    expect(result.slopes).toBeGreaterThan(40);
    expect(result.roughness).toBeGreaterThan(10);
    expect(result.farSlopes).toBe(1);
    expect(result.farJoint).toBeLessThan(result.course * .1);
  } finally {
    await browser.close();
  }
});
