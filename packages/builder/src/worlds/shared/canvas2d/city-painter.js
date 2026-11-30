import { visibleSpans } from "./city-mesh.js";
import { neutralLight, lamplight } from "./city-lighting.js";
import { atmosphereOrder, solidAlpha } from "./city-atmosphere-order.js";
import { atmosphereGpu } from "./city-atmosphere-gpu.js";
import { cityHome, isometric } from "@noopolis/model";
import { trafficAttributes, trafficGpu } from "./traffic-render.js";
import { citySoftwarePainter } from "./city-software-painter.js";
import { drawTrafficOpacity, robotBodyFrame, robotDetailBudget } from "./robot-body-render.js";

const vertexSource = `attribute vec3 point;
attribute vec3 color;
attribute float particleAlpha;
varying float coverage;
${trafficAttributes}
uniform vec3 rightAxis, downAxis, frontAxis;
uniform vec2 gain, origin;
uniform vec2 depthScale;
uniform vec3 daylightGain;
uniform float nightGlow;
varying vec3 ink;
void main(){
  vec3 world=trafficPass?worldPoint(point):point;
  vec2 xy=vec2(dot(world,rightAxis),dot(world,downAxis))*gain+origin;
  coverage=particleAlpha;
  gl_Position=vec4(xy,-dot(world,frontAxis)*depthScale.x+depthScale.y,1.0);
  vec3 base=trafficPass && color.r<0.?itemInk*(-color.r):vec3(color.rg,color.b<0.?-1.-color.b:color.b);
  ink=mix(base*daylightGain,vec3(${lamplight.map(x=>x.toFixed(3)).join(",")}),color.b<0.?nightGlow:0.);
}`;
const fragmentSource = `precision mediump float;
varying vec3 ink;
uniform float opacity;
uniform int atmospherePass;
varying float coverage;
void main(){
  if(atmospherePass==1 && coverage<${solidAlpha}) discard;
  if(atmospherePass==2 && (coverage<=0. || coverage>=${solidAlpha})) discard;
  gl_FragColor=vec4(ink,atmospherePass==2 ? coverage : opacity);
}`;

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

export function cityPainter(canvas, mesh) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, powerPreference: "low-power" });
  if (!gl) return citySoftwarePainter(canvas, mesh);
  const p = program(gl),
    array = gl.createBuffer();
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, array);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
  const sections = [];
  const districtBuffers = new Map();
  const attrs = ["point", "color"].map((key) => gl.getAttribLocation(p, key));
  function bind(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    attrs.forEach((id, i) => {
      gl.enableVertexAttribArray(id);
      gl.vertexAttribPointer(id, 3, gl.FLOAT, false, 24, i * 12);
    });
  }
  const vehicles = trafficGpu(gl, p, bind);
  const uniforms = Object.fromEntries(
    ["rightAxis", "downAxis", "frontAxis", "gain", "origin", "depthScale", "opacity", "daylightGain", "nightGlow"].map((key) => [
      key,
      gl.getUniformLocation(p, key),
    ]),
  );
  const order = atmosphereOrder(), weatherGpu = atmosphereGpu(gl, p, attrs, uniforms), extents = new WeakMap();
  function extent(part) {
    if (!extents.has(part)) {
      let size = 1;
      for (const face of part.faces) for (const [x, y, z] of face.points)
        size = Math.max(size, Math.abs(x) + Math.abs(y) + Math.abs(z));
      extents.set(part, size);
    }
    return extents.get(part);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.uniform1f(uniforms.opacity, 1);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);
  function withOpacity(alpha, draw) {
    if (alpha === 1) {
      draw();
      return;
    }
    // Blend the nearest cover surface once, even where its trim overlaps a wall.
    gl.colorMask(false, false, false, false);
    draw();
    gl.colorMask(true, true, true, true);
    gl.depthFunc(gl.EQUAL);
    gl.enable(gl.BLEND);
    gl.uniform1f(uniforms.opacity, alpha);
    draw();
    gl.uniform1f(uniforms.opacity, 1);
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
  }
  function drawSpans(part, hidden, first, end) {
    if (end <= first) return;
    if (hidden?.size && part.figures?.size) {
      for (const [from, to] of visibleSpans(part.figures, hidden, first, end))
        gl.drawArrays(gl.TRIANGLES, from, to - from);
    } else gl.drawArrays(gl.TRIANGLES, first, end - first);
  }
  function drawSection(camera, { mesh: part, alpha, first = 0, end = part.vertices.length / 6 }, index, hidden, detail) {
    if (alpha <= 0 || end <= first) return;
    let buffer = array;
    if (part !== mesh) {
      const slot = (sections[index] ||= { buffer: gl.createBuffer() });
      buffer = slot.buffer;
      if (slot.mesh !== part) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(part.vertices), gl.STATIC_DRAW);
        slot.mesh = part;
      }
    }
    withOpacity(alpha, () => {
      bind(buffer);
      drawSpans(part, detail?.hidden ?? hidden, first, end);
      if (detail) vehicles.draw(camera, detail.parts);
    });
  }
  function districtMesh(part) {
    let buffer = districtBuffers.get(part);
    if (!buffer) {
      districtBuffers.set(part, buffer=gl.createBuffer());
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(part.vertices),gl.STATIC_DRAW);
    }
    bind(buffer);
    gl.drawArrays(gl.TRIANGLES,0,part.vertices.length/6);
  }
  function setAxes(camera, axes, x, y, depth, inverseFar) {
    gl.uniform3fv(uniforms.rightAxis,axes.right);
    gl.uniform3fv(uniforms.downAxis,axes.down);
    gl.uniform3fv(uniforms.frontAxis,axes.front);
    gl.uniform2f(uniforms.origin,(2*x)/camera.w-1,1-(2*y)/camera.h);
    gl.uniform2f(uniforms.depthScale,inverseFar,-depth*inverseFar);
  }
  return {
    replace(next) {
      mesh = next;
      gl.bindBuffer(gl.ARRAY_BUFFER, array);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
      extents.delete(next);
    },
    draw(c, ratio, overlay, traffic, lighting = neutralLight, atmosphere, districts, selectedId, motion) {
      const scene = order.prepare(atmosphere, c);
      const bodies = robotBodyFrame(c, mesh, overlay, traffic,
        vehicles.instanced ? robotDetailBudget.instanced : robotDetailBudget.plain, selectedId, motion);
      let far = extent(mesh);
      for (const layer of overlay?.layers || []) far = Math.max(far, extent(layer.mesh));
      for (const slot of scene.slots) far = Math.max(far, slot.extent);
      // Size the depth range from the meshes actually drawn, so a body draws the same however it was detailed.
      for (const body of bodies.traffic || []) far = Math.max(far,
        Math.abs(body.at[0]) + Math.abs(body.at[1]) + Math.abs(body.at[2]) + 2 * body.mesh.radius * body.scale);
      const inverseFar = 1 / (Math.max(far,districts?.extent || 0) + 2);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform3fv(uniforms.daylightGain, lighting.gain);
      gl.uniform1f(uniforms.nightGlow, lighting.glow);
      setAxes(c,c,c.ox,c.oy,0,inverseFar);
      gl.uniform2f(uniforms.gain, (2 * c.scale) / c.w, (-2 * c.scale) / c.h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      bind(array);
      const count = mesh.vertices.length / 6;
      const baseHidden = bodies.base?.hidden ?? overlay?.hidden;
      if (!overlay) drawSpans(mesh, baseHidden, 0, count);
      else if (!overlay.replaceAll) {
        drawSpans(mesh, baseHidden, 0, overlay.first);
        drawSpans(mesh, baseHidden, overlay.end, count);
      }
      if (bodies.base) vehicles.draw(c, bodies.base.parts);
      if (districts?.highlight) {
        const { wash,line,alpha }=districts.highlight;
        gl.enable(gl.BLEND);
        gl.uniform1f(uniforms.opacity,alpha);
        districtMesh(wash);
        gl.uniform1f(uniforms.opacity,1);
        gl.disable(gl.BLEND);
        districtMesh(line);
      }
      if (districts?.titles.length) {
        for (const title of districts.titles) {
          const {mesh:letters,view}=title;
          setAxes(c,view,view.x,view.y,view.depth,inverseFar);
          districtMesh(letters);
          if (title===districts.highlight?.title) districtMesh(title.accent);
        }
        setAxes(c,c,c.ox,c.oy,0,inverseFar);
      }
      drawTrafficOpacity(bodies.traffic, (items, alpha) => withOpacity(alpha, () => vehicles.draw(c, items)));
      overlay?.layers.forEach((part, i) => drawSection(c, part, i, part.hidden ?? overlay.hidden, bodies.layers.get(part)));
      if (weatherGpu.draw(scene, lighting.gain)) bind(array);
      return bodies.idleVisible;
    },
    dispose() {
      weatherGpu.dispose(); order.clear();
      vehicles.dispose();
      gl.deleteBuffer(array);
      for (const slot of sections) if (slot) gl.deleteBuffer(slot.buffer);
      for (const buffer of districtBuffers.values()) gl.deleteBuffer(buffer);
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
