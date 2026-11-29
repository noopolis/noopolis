import { robotMotionPoint, robotMotionShader } from "./robot-body-motion.js";

export const trafficInstanceFloats = 13;
const instanceBytes = trafficInstanceFloats * Float32Array.BYTES_PER_ELEMENT;

// The identity transforms are also used for the street and building assets.
export const trafficAttributes = `
attribute vec4 itemAtScale;
attribute vec3 itemTurnStep;
attribute vec3 itemInk;
attribute vec3 itemDeformation;
uniform bool trafficPass;
${robotMotionShader}
vec3 worldPoint(vec3 p) {
  p=robotMotionPoint(p,itemDeformation);
  float legs=clamp((.44-p.y)/.36,0.,1.);
  float arms=step(.235,abs(p.z))*step(.44,p.y)*clamp((.85-p.y)/.34,0.,1.);
  float swing=(legs-arms)*sign(p.z)*itemTurnStep.z;
  p.xy+=vec2(.20*swing,.065*max(0.,swing));
  vec2 t=itemTurnStep.xy;
  return itemAtScale.xyz+itemAtScale.w*vec3(t.x*p.x-t.y*p.z,p.y,t.y*p.x+t.x*p.z);
}`;

export function trafficPoint(point, instance) {
  let [x, y, z] = instance.deformation ? robotMotionPoint(point, instance.deformation) : point;
  const { at, scale, turn: [c, s], step } = instance;
  if (step) {
    const legs = Math.min(1, Math.max(0, (.44 - y) / .36));
    const arms = Math.abs(z) >= .235 && y >= .44 ? Math.min(1, Math.max(0, (.85 - y) / .34)) : 0;
    const swing = (legs - arms) * Math.sign(z) * step;
    x += .2 * swing;
    y += .065 * Math.max(0, swing);
  }
  return [at[0] + scale * (c * x - s * z), at[1] + scale * y, at[2] + scale * (s * x + c * z)];
}

export function trafficVisible(item, camera) {
  const p = camera.project(item.at), r = item.mesh.radius * item.scale * camera.scale;
  return p.x + r >= 0 && p.y + r >= 0 && p.x - r <= camera.w && p.y - r <= camera.h;
}

// One immutable buffer per body shape. A rush-hour crowd streams only transforms,
// strides and paint colors. Older WebGL implementations can use the same attributes per draw.
export function trafficGpu(gl, program, bindGeometry) {
  const glInstances = gl.getExtension("ANGLE_instanced_arrays");
  const buffers = new Map(), groups = new Map(), active = [];
  const at = gl.getAttribLocation(program, "itemAtScale"), turn = gl.getAttribLocation(program, "itemTurnStep"),
    ink = gl.getAttribLocation(program, "itemInk"), deform = gl.getAttribLocation(program, "itemDeformation");
  const attributes = [at, turn, ink, deform], still = [0, 0, 0];
  const pass = gl.getUniformLocation(program, "trafficPass");
  let stream, slots = new Float32Array(0);
  function reset() {
    for (const a of attributes) {
      gl.disableVertexAttribArray(a);
      glInstances?.vertexAttribDivisorANGLE(a, 0);
    }
    gl.vertexAttrib4f(at, 0, 0, 0, 1);
    gl.vertexAttrib3f(turn, 1, 0, 0);
    gl.vertexAttrib3f(ink, 1, 1, 1);
    gl.vertexAttrib3f(deform, 0, 0, 0);
  }
  reset();
  function geometry(mesh) {
    let buffer = buffers.get(mesh);
    if (!buffer) {
      buffers.set(mesh, buffer = gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
    }
    bindGeometry(buffer);
  }
  function draw(camera, instances) {
    let count = 0;
    for (const item of instances || []) {
      if (!trafficVisible(item, camera)) continue;
      let group = groups.get(item.mesh);
      if (!group) groups.set(item.mesh, group = []);
      if (!group.length) active.push(group);
      group.push(item);
      count++;
    }
    if (!count) return;
    gl.uniform1i(pass, 1);
    if (glInstances) {
      stream ??= gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, stream);
      if (slots.length < count * trafficInstanceFloats) {
        slots = new Float32Array(trafficInstanceFloats * 2 ** Math.ceil(Math.log2(count)));
        gl.bufferData(gl.ARRAY_BUFFER, slots.byteLength, gl.STREAM_DRAW);
      }
      let i = 0;
      for (const group of active) for (const item of group) {
        slots.set(item.at, i); slots[i + 3] = item.scale;
        slots.set(item.turn, i + 4); slots[i + 6] = item.step;
        slots.set(item.ink, i + 7);
        slots.set(item.deformation || still, i + 10); i += trafficInstanceFloats;
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, slots.subarray(0, count * trafficInstanceFloats));
      for (const a of attributes) { gl.enableVertexAttribArray(a); glInstances.vertexAttribDivisorANGLE(a, 1); }
    }
    let offset = 0;
    for (const group of active) {
      const shape = group[0].mesh, vertices = shape.vertices.length / 6;
      geometry(shape);
      if (glInstances) {
        gl.bindBuffer(gl.ARRAY_BUFFER, stream);
        gl.vertexAttribPointer(at, 4, gl.FLOAT, false, instanceBytes, offset);
        gl.vertexAttribPointer(turn, 3, gl.FLOAT, false, instanceBytes, offset + 16);
        gl.vertexAttribPointer(ink, 3, gl.FLOAT, false, instanceBytes, offset + 28);
        gl.vertexAttribPointer(deform, 3, gl.FLOAT, false, instanceBytes, offset + 40);
        glInstances.drawArraysInstancedANGLE(gl.TRIANGLES, 0, vertices, group.length);
        offset += group.length * instanceBytes;
      } else for (const item of group) {
        gl.vertexAttrib4f(at, ...item.at, item.scale);
        gl.vertexAttrib3f(turn, ...item.turn, item.step);
        gl.vertexAttrib3fv(ink, item.ink);
        gl.vertexAttrib3fv(deform, item.deformation || still);
        gl.drawArrays(gl.TRIANGLES, 0, vertices);
      }
      group.length = 0;
    }
    active.length = 0;
    reset();
    gl.uniform1i(pass, 0);
  }
  return { draw, instanced: Boolean(glInstances), dispose() {
    for (const buffer of buffers.values()) gl.deleteBuffer(buffer);
    if (stream) gl.deleteBuffer(stream);
    buffers.clear();
    groups.clear();
    slots = new Float32Array(0);
  } };
}
