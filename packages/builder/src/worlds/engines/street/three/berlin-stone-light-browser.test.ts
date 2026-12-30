import { expect, test } from "vitest";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { stoneLightProbe } from "../../../shared/three/landmark-stone-test-support.ts";
import { squareChunk } from "./berlin-square-paving.ts";

// Read the real shader under uniform light, away from the render clock, moving sky and automatic exposure.
test("a stone portico keeps deep shade, mirrors the sky, lights the stair and warms only the square", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async () => {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    const measures = await page.evaluate(({ shader, vertex, names }) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 8;
      const gl = canvas.getContext("webgl2")!, program = gl.createProgram()!;
      const attach = (type: number, body: string) => {
        const part = gl.createShader(type)!;
        gl.shaderSource(part, "#version 300 es\nprecision highp float;\nprecision highp int;\n" + body);
        gl.compileShader(part);
        if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part) ?? "compile");
        gl.attachShader(program, part);
        gl.deleteShader(part);
      };
      attach(gl.VERTEX_SHADER, vertex);
      attach(gl.FRAGMENT_SHADER, shader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? "link");
      gl.useProgram(program);
      const u = (name: string) => gl.getUniformLocation(program, name);
      gl.uniform4f(u("sunShadowParams"), -1, 0, 0, 0);
      gl.uniform3f(u("daylightGain"), 1, 1, 1);
      gl.uniform3f(u("stoneTint"), 1, 1, 1);
      gl.uniform3f(u("sunSkyTint"), .7, .8, .91);
      gl.uniform4f(u("floodBands[0]"), 0, 26.4, 1.4, .048);
      gl.uniform4f(u("floodBands[1]"), 26.4, 41.5, 1.89, .034);
      const sample = (name: string, open: number, night = 0, eye = 0, x = 33, z = 2.36, height = 1.03) => {
        gl.uniform3f(u("at"), x, height, z);
        gl.uniform1i(u("finish"), names.indexOf(name));
        gl.uniform1f(u("nightGlow"), night);
        gl.uniform1f(u("openness"), open);
        gl.uniform4f(u("viewEye"), 1, eye, 0, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const pixel = new Uint8Array(4);
        gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return [...pixel];
      };
      const nightFace = (name: string, x: number, z: number, height = 2) => sample(name, .68, 1, 0, x, z, height)[0]!;
      const warmth = (x: number, z: number) => {
        const pixel = sample("square", 0, 1, 0, x, z);
        return pixel[0]! - pixel[2]!;
      };
      const corners = [0, 1].flatMap((tower) => [-14, 14].flatMap((x) => [-14, 14].map((z) =>
        warmth((tower ? 46.38 : 45.12) + x, (tower ? 98.89 : -85.88) + z))));
      const flanks = [[14, 32], [14, -33], [24, 20], [24, -20], [-27, 21], [-27, -21]];
      const result = {
        corners, returns: flanks.map(([x, z]) => warmth(x!, z!)),
        fade: Array.from({ length: 41 }, (_, i) => warmth(14 + i, 34)),
        frontGlass: nightFace("glass", 12, 0), column: nightFace("column", 12, 0),
        wall: nightFace("stone", 12, 0), foot: nightFace("stone", 12, 0, 0),
        front: [nightFace("plaster", 13, 0), nightFace("plaster", 13, 2.36)],
        back: [nightFace("plaster", -13, 0), nightFace("plaster", -13, 2.36)],
        marble: [sample("marble", .05, 1)[0]!, sample("marble", .9, 1)[0]!],
        coast: [90, 101, 112, 123, 135].map((x) => sample("square", .2, 1, 0, x)[2]!),
        porch: [23, 67].map((x) => nightFace("square", x, -86)),
        dark: sample("stone", .05), light: sample("stone", .83), sky: sample("glass", .68, 0, -.5),
        street: sample("glass", .68, 0, .5), step: sample("step", .48, 1), pool: sample("square", .2, 1),
        unlit: sample("square", 0, 1, 0, -4), away: sample("square", .2, 1, 0, 200), day: sample("square", 0),
      };
      gl.deleteProgram(program);
      return result;
    }, stoneLightProbe(squareChunk.slice(squareChunk.indexOf("vec3 squareSpill"), squareChunk.indexOf("vec4 squareBand"))));
    expect(measures.dark[0]!).toBeLessThan(measures.light[0]! * .15);
    expect(measures.sky[2]!).toBeGreaterThan(measures.street[2]! * 3);
    expect(measures.step[0]!).toBeGreaterThan(30);
    expect(measures.pool[0]!).toBeGreaterThan(measures.pool[2]!);
    expect(measures.day).toEqual(measures.away);
    expect(measures.unlit).toEqual(measures.away);
    expect(measures.frontGlass).toBeGreaterThan(35);
    expect(measures.column).toBeGreaterThan(measures.wall);
    expect(measures.foot).toBeGreaterThan(12);
    expect(measures.front[1]! - measures.front[0]!).toBeGreaterThan(45);
    expect(measures.back[0]!).toBeGreaterThan(35);
    expect(Math.abs(measures.back[0]! - measures.back[1]!)).toBeLessThan(8);
    expect(measures.marble[1]!).toBeGreaterThan(measures.marble[0]! * 1.6);
    expect(Math.min(...measures.corners, ...measures.returns)).toBeGreaterThan(0);
    const fall = measures.fade.map((light, k) => Math.abs(light - (measures.fade[k + 1] ?? light)));
    expect(Math.max(...fall)).toBeLessThan(5);
    expect(measures.fade[0]! - measures.fade[15]!).toBeLessThan(measures.fade[0]! - measures.fade[40]!);
    expect(measures.porch[1]!).toBeGreaterThan(measures.porch[0]! + 8);
    expect(new Set(measures.coast).size).toBe(5);
    expect(measures.coast).toEqual([...measures.coast].sort((a, b) => a - b));
  } finally {
    await browser.close();
  }
});
