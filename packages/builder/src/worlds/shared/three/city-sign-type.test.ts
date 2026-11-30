import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { cityMesh } from "./city-mesh.ts";
import { placeAt } from "../view/scene-picking.ts";
import { drawSignLine, measureSign } from "./city-sign-type.ts";
import type { SignLayout } from "./city-sign-type.ts";
import { glyphs } from "../layout/city-sign-font.ts";
import type { Point, SceneCamera } from "../layout/scene-camera.ts";

declare global {
  interface Window { signPilot(backend: string): { gold: number; returns: number } }
}

// A point read as three numbers, NaN where one is missing so any comparison fails.
const xyz = (p: Point): [number, number, number] => [p[0] ?? NaN, p[1] ?? NaN, p[2] ?? NaN];
const need = <T>(value: T | undefined): T => {
  assert.ok(value !== undefined);
  return value;
};

function sign(text: string, options?: SignLayout) {
  const mesh = cityMesh();
  mesh.tag("roof");
  const width = drawSignLine(mesh, text, options);
  return { mesh, width };
}

test("lettering preserves case, real kerning, accents and a whole-line native fallback", () => {
  assert.ok(measureSign("AV") < measureSign("AA") - .08);
  assert.ok(measureSign("A V") > measureSign("AV") + .2);
  assert.notEqual(measureSign("Canal Ward"), measureSign("CANAL WARD"));
  assert.deepEqual(sign("École").mesh.vertices, sign("E\u0301cole").mesh.vertices);
  for (const text of ["São Paulo", "Łódź", "G7", "Bäckerei", "Málaga", "Société 3"])
    assert.ok(measureSign(text) > 0);
  for (const text of ["", "   ", "Tokyo 東京", "בית ספר", "Café\u{1f311}"]) {
    const { mesh, width } = sign(text);
    assert.equal(measureSign(text), 0);
    assert.equal(width, 0);
    assert.equal(mesh.vertices.length, 0);
  }
});

test("fitting, extrusion, reverse mounts and the descender share one physical coordinate system", () => {
  const options = { x: 12, y: 7, z: -3, height: 2, width: 4, depth: .17, face: "#ff8b70", side: "#774237" };
  const a = sign("Étage 7",options), b = sign("Étage 7",{ ...options, reverse:true });
  assert.equal(a.width, 4);
  assert.equal(a.mesh.faces.length, b.mesh.faces.length);
  const owner = a.mesh.owners.get("roof");
  assert.ok(owner);
  const low = xyz(owner.min), high = xyz(owner.max);
  assert.ok(Math.abs(low[0] - 10) < 1e-9 && Math.abs(high[0] - 14) < 1e-9);
  assert.ok(low[1] < 7 && high[1] > 7 + 4/measureSign("Étage 7"));
  for (let i = 0; i < a.mesh.faces.length; i++) {
    const face = need(a.mesh.faces[i]), reversed = need(b.mesh.faces[i]);
    assert.equal(face.owner, "roof");
    face.points.forEach((point, j) => {
      const [x, y, z] = xyz(point), p = xyz(need(reversed.points[j]));
      assert.ok(Math.abs(x+p[0]-24) < 1e-9);
      assert.equal(y,p[1]); assert.ok(Math.abs(z+p[2]+6) < 1e-9);
    });
  }
  assert.ok(a.mesh.faces.some(f => f.points.every(p => p[2] === -3)));
  assert.ok(a.mesh.faces.some(f => f.points.every(p => p[2] === -3+.17)));
  assert.ok(a.mesh.faces.some(f => f.points.some(p => p[2] === -3) && f.points.some(p => xyz(p)[2] > -3)));
});

test("open counters in A, B, O and 8 can be seen and picked through from either side", () => {
  const letters: [string, [number, number][], [number, number][]][] = [
    ["A",[[0,.56]],[[0,.31]]], ["B",[[.01,.74],[.01,.29]],[[-.28,.5]]],
    ["O",[[0,.5]],[[-.41,.5]]], ["8",[[0,.74],[0,.31]],[[0,.52]]],
  ];
  for (const [letter, holes, strokes] of letters) {
    const { mesh } = sign(letter,{ height:1, depth:.16 });
    for (const toward of [-1,1]) {
      const cam: SceneCamera = { right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1], scale: 1, ox: 0, oy: 0, w: 0, h: 0,
        fit: 1, center: [0, 0, 0], project: point => {
          const [x, y, z] = xyz(point);
          return { x: 50*x*toward+100, y: 120-50*y, depth: toward*z };
        } };
      const hit = ([x, y]: [number, number]) => placeAt(mesh,cam,100+50*x*toward,120-50*y);
      for (const p of holes) assert.equal(hit(p),null,letter + " has a clear counter");
      for (const p of strokes) assert.equal(hit(p),"roof",letter + " has a physical stroke");
    }
  }
});

test("every bundled glyph makes finite, nondegenerate convex caps and bounded miniature geometry", () => {
  let maxTriangles = 0;
  for (const text of Object.keys(glyphs)) {
    if (!text.trim()) continue;
    const { mesh, width } = sign(text);
    assert.ok(width > 0 && mesh.vertices.every(Number.isFinite), text);
    maxTriangles = Math.max(maxTriangles, mesh.vertices.length/18);
    for (const face of mesh.faces.filter(f => f.points.every(p => p[2] === .14))) {
      const points = face.points;
      let area = 0;
      for (let i = 0; i < points.length; i++) {
        const a = xyz(need(points[i])), b = xyz(need(points[(i+1)%points.length])), c = xyz(need(points[(i+2)%points.length]));
        assert.ok((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]) >= -1e-8, text);
        area += a[0]*b[1]-b[0]*a[1];
      }
      assert.ok(area > 0, text);
    }
  }
  assert.ok(maxTriangles < 400, String(maxTriangles));
  assert.ok(sign("Canal Ward").mesh.vertices.length/18 < 1000);
});

test("a curved dimensional roof sign draws its bright face, shaded returns and an open counter in offline Chrome",
  { skip: !process.env.NOOPOLIS_PLAYWRIGHT }, async t => {
    const [{ chromium }, { build }] = await Promise.all([import(process.env.NOOPOLIS_PLAYWRIGHT ?? "") as Promise<typeof import("playwright-core")>,import("esbuild")]);
    const { outputFiles } = await build({ stdin: { resolveDir: fileURLToPath(new URL(".",import.meta.url)),
      contents: `
        import { cityMesh } from "./city-mesh.ts";
        import {testPainter} from "../view/painter-test-support.ts";
        import { drawSignLine } from "./city-sign-type.ts";
        window.signPilot = backend => {
          document.body.replaceChildren();
          const canvas = document.createElement("canvas"); canvas.width = 720; canvas.height = 230;
          document.body.append(canvas); document.body.style.cssText="margin:0;background:#19282c";
          const m = cityMesh(); m.box(0,-.55,0,13,.55,2,"#76857c");
          m.box(0,-1.1,0,12.8,.55,1.9,"#b3a78e");
          drawSignLine(m,"École 78",{y:.13,z:.64,height:1.25,depth:.22,face:"#ffc47b",side:"#a8503c"});
          const painter=testPainter(backend,canvas,m);
          const yaw=.32, tilt=.25, c=Math.cos(yaw), s=Math.sin(yaw), ct=Math.cos(tilt), st=Math.sin(tilt);
          const cam={w:720,h:230,ox:360,oy:151,scale:52,right:[c,0,-s],down:[s*st,-ct,c*st],front:[s*ct,st,c*ct]};
          cam.project=p=>{const dot=a=>p.reduce((sum,v,i)=>sum+v*a[i],0);return{x:cam.ox+dot(cam.right)*cam.scale,
            y:cam.oy+dot(cam.down)*cam.scale,depth:dot(cam.front)}};
          painter.draw(cam,1);
          const copy=document.createElement("canvas");copy.width=720;copy.height=230;
          const ctx=copy.getContext("2d");ctx.drawImage(canvas,0,0);
          const data=ctx.getImageData(0,0,720,230).data;
          let gold=0,returns=0;
          for(let k=0;k<data.length;k+=4)if(data[k+3]>220){
            if(data[k]>240 && data[k+1]>175 && data[k+2]<155)gold++;
            if(data[k]>90 && data[k]<190 && data[k+1]<98 && data[k+2]<83 && data[k]>data[k+1]*1.7) returns++;
          }
          painter.dispose(); canvas.replaceWith(copy);return {gold,returns};
        };` }, bundle:true,format:"iife",write:false });
    const browser = await chromium.launch({ channel:"chrome",headless:true });
    t.onTestFinished(() => browser.close());
    const page = await browser.newPage({ offline:true,viewport:{width:720,height:230} });
    await page.addScriptTag({ content:need(outputFiles?.[0]).text });
    for (const backend of ["webgl","software"]) {
      const result = await page.evaluate(kind => window.signPilot(kind),backend);
      assert.ok(result.gold > 2600 && result.returns > 300,JSON.stringify(result));
      if (backend === "webgl" && process.env.NOOPOLIS_SIGN_CAPTURE)
        await page.screenshot({ path:process.env.NOOPOLIS_SIGN_CAPTURE });
    }
  });
