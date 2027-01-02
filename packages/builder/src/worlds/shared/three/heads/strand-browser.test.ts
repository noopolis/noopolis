import { DataUtils, Matrix4, Vector3 } from "three";
import { expect, test } from "vitest";
import { loadHeadFile } from "#real-heads";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { readHead } from "./file.ts";
import { collarGLSL } from "./strand-glsl.ts";

// Head to chest at 20:00 on the sofa and 08:15 at the table.
const sofa = new Matrix4().fromArray([
  .99602487, -.07944442, .04028704, 0, .01274732, .57475027, .81822957, 0,
  -.08815876, -.81446345, .57347826, 0, -.0013681, -.10008301, .11479301, 1,
]);
const table = new Matrix4().makeRotationX(.029975).setPosition(0, -.00133606, .00476811);

async function samples(level: string) {
  const { list, part } = await readHead((await loadHeadFile("woman-a-" + level))!);
  const base = part("base"), packed = part("hair"), hair = new Uint16Array(packed.buffer, packed.byteOffset, packed.byteLength / 2);
  const roots: number[] = [], tail: number[] = [];
  for (let i = 0; i < list.hair.scalp[1] * 24; i += 24) {
    const mm = (k: number) => DataUtils.fromHalfFloat(hair[i + k]!) / 1000;
    const point = (k: number) => new Vector3(mm(k), mm(k + 1), mm(k + 2));
    const root = new Vector3().fromArray(base, hair[i]! * 4).add(point(2)), end = root.clone().add(point(12));
    if (root.z > .045 && root.y > .035) roots.push(...root.toArray());
    if (end.y >= -.09 || end.z >= -.05) continue;
    // The same six segments as the scalp in the head renderer.
    for (let j = 0; j <= 6; j++) {
      const t = j / 6, q = 1 - t;
      tail.push(...root.clone().addScaledVector(point(6), 3 * t * q * q).addScaledVector(point(9), 3 * t * t * q).addScaledVector(point(12), t ** 3).toArray());
    }
  }
  return { roots: roots.length / 3, bytes: Buffer.from(new Float32Array(roots.concat(tail)).buffer).toString("base64") };
}

test("a bowed head keeps the front hair and the collar still stops the ponytail", { skip: !process.env.NOOPOLIS_PLAYWRIGHT }, async (t) => {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  for (const level of ["near", "middle"]) {
    const input = await samples(level);
    expect(input.roots).toBeGreaterThan(700);
    const results = await page.evaluate(({ bytes, roots, shader, poses }) => {
      const gl = document.createElement("canvas").getContext("webgl2")!, program = gl.createProgram()!;
      function attach(kind: number, source: string) {
        const part = gl.createShader(kind)!;
        gl.shaderSource(part, "#version 300 es\n" + source);
        gl.compileShader(part);
        if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part)!);
        gl.attachShader(program, part);
      }
      attach(gl.VERTEX_SHADER, `${shader}
        layout(location=0) in vec3 point; uniform mat4 pose; out vec2 kept;
        void main() {
          vec3 p = (pose * vec4(point, 1.)).xyz;
          float depth = p.z + .095 - 12. * p.x * p.x + .35 * max(0., -.17 - p.y);
          kept.y = depth > .05 && smoothstep(-.085, -.05, p.y) < .1 ? 0. : 1.;
          kept.x = collar(p, pose);
          gl_Position = vec4(p, 1.);
        }`);
      attach(gl.FRAGMENT_SHADER, "void main() {}");
      gl.transformFeedbackVaryings(program, ["kept"], gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!);
      gl.useProgram(program);
      const points = Uint8Array.from(atob(bytes), (v) => v.charCodeAt(0)), count = points.length / 12;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(0);
      const out = new Float32Array(2 * count);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, gl.createBuffer());
      gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, out.byteLength, gl.STREAM_READ);
      gl.enable(gl.RASTERIZER_DISCARD);
      return poses.map(pose => {
        gl.uniformMatrix4fv(gl.getUniformLocation(program, "pose"), false, pose);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.endTransformFeedback();
        gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
        let lost = 0, changed = 0, cuts = 0;
        for (let i = 0; i < count; i++) {
          if (i < roots) lost += 1 - out[2 * i]!;
          else {
            if (out[2 * i] !== out[2 * i + 1]) changed++;
            cuts += 1 - out[2 * i + 1]!;
          }
        }
        return { lost, changed, cuts, error: gl.getError() };
      });
    }, { ...input, shader: collarGLSL, poses: [sofa.toArray(), table.toArray()] });
    expect(results[0]!.cuts).toBeGreaterThan(800);
    expect(results[1]!.cuts).toBe(0);
    for (const result of results) expect(result).toMatchObject({ lost: 0, changed: 0, error: 0 });
  }
});
