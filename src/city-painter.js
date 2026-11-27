import { visibleSpans } from "./city-mesh.js";
import { cityHome, isometric } from "./orbit-camera.js";

const vertexSource = `attribute vec3 point;
attribute vec3 color;
uniform vec3 rightAxis, downAxis, frontAxis;
uniform vec2 gain, origin;
uniform float depthScale;
varying vec3 ink;
void main(){
  vec2 xy=vec2(dot(point,rightAxis),dot(point,downAxis))*gain+origin;
  gl_Position=vec4(xy,-dot(point,frontAxis)*depthScale,1.0);
  ink=color;
}`;
const fragmentSource = `precision mediump float;
varying vec3 ink;
uniform float opacity;
void main(){ gl_FragColor=vec4(ink,opacity); }`;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function cityCamera(bounds, height, u, w, h, plan = false, pivot, frame) {
  const [l, r, b, t] = bounds;
  const yaw = plan ? 0 : u.yaw,
    tilt = plan ? Math.PI / 2 : Math.max(0.14, u.tilt);
  const axes = (a, p) => {
    const c = Math.cos(a),
      s = Math.sin(a),
      ct = Math.cos(p),
      st = Math.sin(p);
    return { right: [c, 0, -s], down: [s * st, -ct, c * st], front: [s * ct, st, c * ct] };
  };
  const home = plan
    ? axes(0, Math.PI / 2)
    : u.orthographic
      ? axes(isometric.yaw, isometric.tilt)
      : axes(cityHome.yaw, cityHome.tilt);
  const points = frame || [];
  if (!frame) for (const x of [l, r]) for (const z of [b, t]) for (const y of [0, height]) points.push([x, y, z]);
  const span = (axis) =>
    Math.max(...points.map((p) => dot(p, axis))) - Math.min(...points.map((p) => dot(p, axis)));
  const fit = Math.min(
    (w * (w < 500 ? 0.96 : 0.94)) / Math.max(0.1, span(home.right)),
    (h * 0.92) / Math.max(0.1, span(home.down)),
  );
  const scale = fit * u.zoom,
    a = axes(yaw, tilt),
    center = pivot || [(l + r) / 2, height * 0.43, (b + t) / 2];
  const ox = w / 2 - dot(center, a.right) * scale + u.orbitPan.x,
    oy = h / 2 - dot(center, a.down) * scale + u.orbitPan.y;
  return projectedCamera({ ...a, scale, fit, center, ox, oy, w, h });
}

function projectedCamera(view) {
  const { ox, oy, scale, right, down, front } = view;
  return {
    ...view,
    project(p) {
      return { x: ox + dot(p, right) * scale, y: oy + dot(p, down) * scale, depth: dot(p, front) };
    },
  };
}

export function moveCamera(from, to, fraction) {
  if (!from || fraction >= 1) return to;
  const mix = (a, b) => a + (b - a) * fraction;
  const start = from.project(to.center), end = to.project(to.center);
  const scale = from.scale * (to.scale / from.scale) ** fraction;
  return projectedCamera({
    ...to,
    ox: mix(start.x, end.x) - dot(to.center, to.right) * scale,
    oy: mix(start.y, end.y) - dot(to.center, to.down) * scale,
    scale,
  });
}

function program(gl) {
  const shaders = [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  });
  const p = gl.createProgram();
  shaders.forEach((s) => gl.attachShader(p, s));
  gl.linkProgram(p);
  shaders.forEach((s) => gl.deleteShader(s));
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}

function fallback(canvas, mesh) {
  const ctx = canvas.getContext("2d");
  function draw(cam, ratio, overlay) {
    const w = canvas.width,
      h = canvas.height,
      image = ctx.createImageData(w, h),
      depth = new Float32Array(w * h).fill(-Infinity);
    function paintFace(face, alpha = 1, backdrop) {
      const pts = face.points.map((point) => {
        const p = cam.project(point);
        return { x: p.x * ratio, y: p.y * ratio, z: p.depth };
      });
      const a = pts[0],
        rgb = face.paint.rgb.map((v) => Math.round(v * 255));
      for (let i = 1; i + 1 < pts.length; i++) {
        const b = pts[i],
          c = pts[i + 1],
          det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
        if (Math.abs(det) < 0.00001) continue;
        const l = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
          r = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
        const top = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
          bottom = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
        for (let y = top; y <= bottom; y++)
          for (let x = l; x <= r; x++) {
            const u = ((b.y - c.y) * (x + 0.5 - c.x) + (c.x - b.x) * (y + 0.5 - c.y)) / det;
            const v = ((c.y - a.y) * (x + 0.5 - c.x) + (a.x - c.x) * (y + 0.5 - c.y)) / det;
            if (u < 0 || v < 0 || u + v > 1) continue;
            const z = u * a.z + v * b.z + (1 - u - v) * c.z,
              j = y * w + x;
            if (z < depth[j]) continue;
            depth[j] = z;
            const k = j * 4;
            if (backdrop) {
              const behind = ((1 - alpha) * backdrop[k + 3]) / 255,
                out = alpha + behind;
              for (let n = 0; n < 3; n++) image.data[k + n] = (rgb[n] * alpha + backdrop[k + n] * behind) / out;
              image.data[k + 3] = 255 * out;
            } else {
              image.data[k] = rgb[0];
              image.data[k + 1] = rgb[1];
              image.data[k + 2] = rgb[2];
              image.data[k + 3] = 255;
            }
          }
      }
    }
    if (!overlay?.replaceAll)
      for (const face of mesh.faces) if (!overlay || face.owner !== overlay.id) paintFace(face);
    for (const layer of overlay?.layers || []) {
      if (layer.alpha <= 0) continue;
      const backdrop = layer.alpha < 1 ? image.data.slice() : null;
      const hidden = layer.hidden ?? overlay.hidden;
      for (let i = layer.faceStart ?? 0; i < (layer.faceEnd ?? layer.mesh.faces.length); i++) {
        const face = layer.mesh.faces[i];
        if (!face.figure || !hidden?.has(face.figure)) paintFace(face, layer.alpha, backdrop);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  return {
    draw,
    replace(next) {
      mesh = next;
    },
    dispose() {},
  };
}

export function cityPainter(canvas, mesh) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!gl) return fallback(canvas, mesh);
  const p = program(gl),
    array = gl.createBuffer();
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, array);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
  const sections = [];
  const attrs = ["point", "color"].map((key) => gl.getAttribLocation(p, key));
  function bind(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    attrs.forEach((id, i) => {
      gl.enableVertexAttribArray(id);
      gl.vertexAttribPointer(id, 3, gl.FLOAT, false, 24, i * 12);
    });
  }
  const uniforms = Object.fromEntries(
    ["rightAxis", "downAxis", "frontAxis", "gain", "origin", "depthScale", "opacity"].map((key) => [
      key,
      gl.getUniformLocation(p, key),
    ]),
  );
  // Enclose every rotation, including a district at the far end of a large map.
  function depthRange() {
    const far =
      mesh.faces.reduce(
        (max, f) => Math.max(max, ...f.points.map((v) => Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]))),
        1,
      ) + 2;
    gl.uniform1f(uniforms.depthScale, 1 / far);
  }
  depthRange();
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.uniform1f(uniforms.opacity, 1);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  function drawSection({ mesh: part, alpha, first = 0, end = part.vertices.length / 6 }, index, hidden) {
    if (alpha <= 0 || end <= first) return;
    const spans = hidden?.size && part.figures?.size ? visibleSpans(part.figures, hidden, first, end) : [[first, end]];
    const drawSpans = () => {
      for (const [from, to] of spans) gl.drawArrays(gl.TRIANGLES, from, to - from);
    };
    if (part === mesh) bind(array);
    else {
      const slot = (sections[index] ||= { buffer: gl.createBuffer() });
      bind(slot.buffer);
      if (slot.mesh !== part) {
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.vertices), gl.STATIC_DRAW);
        slot.mesh = part;
      }
    }
    if (alpha === 1) {
      drawSpans();
      return;
    }
    // Blend the nearest cover surface once, even where its trim overlaps a wall.
    gl.colorMask(false, false, false, false);
    drawSpans();
    gl.colorMask(true, true, true, true);
    gl.depthFunc(gl.EQUAL);
    gl.enable(gl.BLEND);
    gl.uniform1f(uniforms.opacity, alpha);
    drawSpans();
    gl.uniform1f(uniforms.opacity, 1);
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
  }
  return {
    replace(next) {
      mesh = next;
      gl.bindBuffer(gl.ARRAY_BUFFER, array);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
      depthRange();
    },
    draw(c, ratio, overlay) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform3fv(uniforms.rightAxis, c.right);
      gl.uniform3fv(uniforms.downAxis, c.down);
      gl.uniform3fv(uniforms.frontAxis, c.front);
      gl.uniform2f(uniforms.gain, (2 * c.scale) / c.w, (-2 * c.scale) / c.h);
      gl.uniform2f(uniforms.origin, (2 * c.ox) / c.w - 1, 1 - (2 * c.oy) / c.h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      bind(array);
      const count = mesh.vertices.length / 6;
      if (!overlay) gl.drawArrays(gl.TRIANGLES, 0, count);
      else {
        if (!overlay.replaceAll) {
          gl.drawArrays(gl.TRIANGLES, 0, overlay.first);
          gl.drawArrays(gl.TRIANGLES, overlay.end, count - overlay.end);
        }
        overlay.layers.forEach((part, i) => drawSection(part, i, part.hidden ?? overlay.hidden));
      }
    },
    dispose() {
      gl.deleteBuffer(array);
      for (const slot of sections) if (slot) gl.deleteBuffer(slot.buffer);
      gl.deleteProgram(p);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

// Picking uses the visible triangle's interpolated depth, also in the software renderer.
export function placeAt(mesh, cam, x, y, overlay) {
  let best = -Infinity,
    owner = null;
  const sources = [{ mesh }, ...(overlay?.layers.filter(layer => layer.alpha >= 0.5) || [])];
  for (const { mesh: source, hidden = overlay?.hidden } of sources)
    for (const [id, item] of source.owners) {
      if (source === mesh && id === overlay?.id) continue;
      const corners = [];
      for (const xx of [item.min[0], item.max[0]])
        for (const yy of [item.min[1], item.max[1]])
          for (const zz of [item.min[2], item.max[2]]) corners.push(cam.project([xx, yy, zz]));
      if (
        corners.every((p) => p.x < x) ||
        corners.every((p) => p.x > x) ||
        corners.every((p) => p.y < y) ||
        corners.every((p) => p.y > y)
      )
        continue;
      for (const face of item.faces) {
        if (face.figure && hidden?.has(face.figure)) continue;
        const pts = face.points.map(cam.project),
          a = pts[0];
        for (let i = 1; i + 1 < pts.length; i++) {
          const b = pts[i],
            c = pts[i + 1],
            det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
          if (Math.abs(det) < 0.001) continue;
          const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / det,
            v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / det;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = a.depth * u + b.depth * v + c.depth * (1 - u - v);
          if (z > best) {
            best = z;
            owner = face.owner;
          }
        }
      }
    }
  return owner;
}
