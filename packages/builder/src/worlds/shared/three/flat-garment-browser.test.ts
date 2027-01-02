import { Quaternion, Vector3 } from "three";
import { expect, test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";
import { armShader, armTwist, seatStep } from "./flat-twist.ts";
import { garmentPose } from "./flat-grip-test-support.ts";
import { crowdVertex } from "./library/shader.ts";

test("the sofa contact check follows the sweater shader at the waist, elbows and wrists", { skip: !driver }, async () => {
  const pose = new Int16Array(67 * 8), twist = armTwist(false);
  for (const [bone, turn] of [[0, 0], [59, 1.1], [62, 1.3], [7, 0], [31, 0], [8, .7], [32, -.9]] as const) {
    const q = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), turn);
    pose.set(q.toArray().map(x => Math.round(x * 32767)), bone * 8);
  }
  twist.update(pose);
  const { armElbow, armSpan, armHalfTurn, seated } = twist.uniforms;
  const samples = [[0, .1, .8, -.1], [8, .32, 1.16, -.01], [8, .42, 1.06, .06], [32, -.36, 1.08, .03], [32, -.48, .98, .16]];
  const offsets = new Int8Array(samples.length * 3);
  offsets.set([7, -16, 23]);
  const apply = garmentPose(false, pose, offsets);
  const expected = samples.flatMap(([bone, x, y, z], i) => {
    const p = new Vector3(x, y, z);
    apply(p, i, bone!);
    return p.toArray();
  });
  const shader = `#version 300 es
    precision highp float;
    ${crowdVertex(true).match(/vec3 turned\([^}]+}/)![0]}
    ${armShader}
    out vec3 result;
    uniform vec4 samplePoint;
    uniform vec3 displacement;
    void main() {
      vec3 p=samplePoint.yzw+displacement*${seatStep}, n=vec3(0.);
      unwind(int(samplePoint.x),p,n);
      result=p;
      gl_Position=vec4(p,1.);
    }`;
  const browser = await launchChrome();
  try {
    const page = await browser.newPage();
    const actual = await page.evaluate(({ shader, samples, shift, elbow, span, angles }) => {
      const gl = document.createElement("canvas").getContext("webgl2")!;
      const program = gl.createProgram()!;
      function attach(type: number, source: string) {
        const part = gl.createShader(type)!;
        gl.shaderSource(part, source);
        gl.compileShader(part);
        if (!gl.getShaderParameter(part, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(part)!);
        gl.attachShader(program, part);
      }
      attach(gl.VERTEX_SHADER, shader);
      attach(gl.FRAGMENT_SHADER, "#version 300 es\nprecision highp float; out vec4 c; void main(){c=vec4(0.);}");
      gl.transformFeedbackVaryings(program, ["result"], gl.INTERLEAVED_ATTRIBS);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!);
      gl.useProgram(program);
      const uniform = (name: string) => gl.getUniformLocation(program, name);
      gl.uniform3fv(uniform("armElbow"), elbow);
      gl.uniform4fv(uniform("armSpan"), span);
      gl.uniform2fv(uniform("armHalfTurn"), angles);
      const target = gl.TRANSFORM_FEEDBACK_BUFFER, buffer = gl.createBuffer()!;
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, 12, gl.STREAM_READ);
      gl.bindBufferBase(target, 0, buffer);
      gl.enable(gl.RASTERIZER_DISCARD);
      return samples.flatMap((sample, i) => {
        gl.uniform4fv(uniform("samplePoint"), sample);
        gl.uniform3fv(uniform("displacement"), shift.slice(3 * i, 3 * i + 3));
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, 1);
        gl.endTransformFeedback();
        const result = new Float32Array(3);
        gl.getBufferSubData(target, 0, result);
        return Array.from(result);
      });
    }, { shader, samples, shift: Array.from(offsets, v => v * seated.value), elbow: [...armElbow.value],
      span: armSpan.value, angles: Array.from(armHalfTurn.value) });
    expect(actual).toHaveLength(expected.length);
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 5));
  } finally { await browser.close(); }
});
