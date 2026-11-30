export function atmosphereGpu(gl, program, attrs, uniforms) {
  const alpha = gl.getAttribLocation(program, "particleAlpha"), storage = new Map();
  const pass = gl.getUniformLocation(program, "atmospherePass");
  gl.disableVertexAttribArray(alpha);
  gl.vertexAttrib1f(alpha, 1);

  function bind(slot, base) {
    let gpu = storage.get(slot);
    if (!gpu) storage.set(slot, gpu = { vertices: gl.createBuffer(), indices: gl.createBuffer(), capacity: 0 });
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vertices);
    if (gpu.version !== slot.version) {
      const used = slot.count * 7;
      if (used > gpu.capacity) {
        gpu.capacity = 2 ** Math.ceil(Math.log2(used));
        gl.bufferData(gl.ARRAY_BUFFER, gpu.capacity * 4, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, slot.data.subarray(0, used));
      gpu.version = slot.version;
    }
    gl.vertexAttribPointer(attrs[0], 3, gl.FLOAT, false, 28, base * 28);
    gl.vertexAttribPointer(attrs[1], 3, gl.FLOAT, false, 28, base * 28 + 12);
    gl.vertexAttribPointer(alpha, 1, gl.FLOAT, false, 28, base * 28 + 24);
    return gpu;
  }

  function draw({ slots, batches }, gain) {
    if (!slots.some(slot => slot.solid || slot.transparent)) return false;
    gl.enableVertexAttribArray(alpha);
    // Weather and lamps carry their final color for this observation.
    gl.uniform3f(uniforms.daylightGain, 1, 1, 1);
    // The opaque interiors share the roof/vehicle depth buffer. A rain streak
    // can pass through their silhouette without appearing through the cloud.
    gl.uniform1i(pass, 1);
    for (const slot of slots) if (slot.solid) {
      bind(slot, 0);
      if (slot.closed) gl.enable(gl.CULL_FACE);
      gl.drawArrays(slot.step === 2 ? gl.LINES : gl.TRIANGLES, 0, slot.count);
      if (slot.closed) gl.disable(gl.CULL_FACE);
    }
    gl.enable(gl.BLEND); gl.depthMask(false); gl.uniform1i(pass, 2);
    for (const slot of slots) if (!slot.air && slot.transparent) {
      bind(slot, 0);
      gl.drawArrays(gl.TRIANGLES, 0, slot.count);
    }
    for (const { slot, base, index, count } of batches) {
      const gpu = bind(slot, base);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.indices);
      if (gpu.order !== batches) {
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, slot.indices.subarray(0, slot.used), gl.DYNAMIC_DRAW);
        gpu.order = batches;
      }
      gl.drawElements(slot.step === 2 ? gl.LINES : gl.TRIANGLES, count, gl.UNSIGNED_SHORT, index * 2);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1i(pass, 0);
    gl.disableVertexAttribArray(alpha); gl.vertexAttrib1f(alpha, 1);
    gl.uniform3fv(uniforms.daylightGain, gain);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return true;
  }

  return { draw, dispose() {
    for (const { vertices, indices } of storage.values()) { gl.deleteBuffer(vertices); gl.deleteBuffer(indices); }
    storage.clear();
  } };
}
