import { expect, test } from "vitest";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { STONE_FINISHES, stoneFragmentShader } from "../../../shared/three/landmark-stone-shader.ts";
import { squareChunk } from "./berlin-square-paving.ts";

// Read the real shader under uniform light, away from the render clock, moving sky and automatic exposure.
test("a stone portico keeps deep shade, mirrors the sky, lights the stair and warms only the square", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async () => {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    const measures = await page.evaluate(({ shader, spill, names }) => {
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
      attach(gl.VERTEX_SHADER, `
        uniform float openness; uniform int finish; uniform vec3 at;
        out vec3 vOwn,vOwnNormal,vNormal,skyWorld;
        out vec4 skyCoord,sunShadowCoord;
        flat out ivec2 vKind; out float vOpen;
        void main(){
          gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
          vOwn=at; skyWorld=vec3(0.); vNormal=vOwnNormal=vec3(1.,0.,0.);
          vOpen=openness; vKind=ivec2(finish,7); skyCoord=sunShadowCoord=vec4(0.);
        }`);
      attach(gl.FRAGMENT_SHADER, shader.replace("void main(){", spill + `
        void main(){
          if(vKind.x<0){fragColor=vec4(squareSpill(vec3(.05,.07,.17),vec3(.5),vOwn.xz,nightGlow),1.);return;}
        `));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? "link");
      gl.useProgram(program);
      const u = (name: string) => gl.getUniformLocation(program, name);
      gl.uniform4f(u("sunShadowParams"), -1, 0, 0, 0);
      gl.uniform3f(u("daylightGain"), 1, 1, 1);
      gl.uniform3f(u("stoneTint"), 1, 1, 1);
      gl.uniform3f(u("sunSkyTint"), .7, .8, .91);
      const sample = (name: string, open: number, night = 0, eye = 0, x = 33) => {
        gl.uniform3f(u("at"), x, 1.03, 2.36);
        gl.uniform1i(u("finish"), names.indexOf(name));
        gl.uniform1f(u("nightGlow"), night);
        gl.uniform1f(u("openness"), open);
        gl.uniform4f(u("viewEye"), 1, eye, 0, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const pixel = new Uint8Array(4);
        gl.readPixels(4, 4, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return [...pixel];
      };
      const result = {
        dark: sample("stone", .05), light: sample("stone", .83), sky: sample("glass", .68, 0, -.5),
        street: sample("glass", .68, 0, .5), step: sample("step", .48, 1), pool: sample("square", 0, 1),
        away: sample("square", 0, 1, 0, 200), day: sample("square", 0),
      };
      gl.deleteProgram(program);
      return result;
    }, {
      shader: stoneFragmentShader, names: STONE_FINISHES.map(([name]) => name),
      spill: squareChunk.slice(squareChunk.indexOf("vec3 squareSpill"), squareChunk.indexOf("vec4 squareBand")),
    });
    expect(measures.dark[0]!).toBeLessThan(measures.light[0]! * .15);
    expect(measures.sky[2]!).toBeGreaterThan(measures.street[2]! * 3);
    expect(measures.step[0]!).toBeGreaterThan(30);
    expect(measures.pool[0]!).toBeGreaterThan(measures.pool[2]!);
    expect(measures.day).toEqual(measures.away);
  } finally {
    await browser.close();
  }
});
