import assert from "node:assert/strict";
import { test } from "vitest";
import { BufferAttribute, BufferGeometry, Mesh, RawShaderMaterial } from "three";
import { clothes } from "./flat-apparel.ts";
import { lidCurves, lidPicture, upperLashes, type FaceMesh } from "./flat-lids.ts";
import { fileOf, nearChild, withChildren } from "./library/child.ts";
import { loadPeopleFile } from "./library/files-node.ts";
import { measureResident } from "./library/near.ts";
import { readNear, readPeople, type NearBody } from "./library/pack.ts";
import { crowdFragment, crowdVertex } from "./library/shader.ts";

const faceOf = (b: NearBody): FaceMesh => {
  const n = b.places.length / 4, [low, reach] = b.span, places = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) places[i * 3 + k] = b.places[i * 4 + k]! / 65535 * reach + low;
  return { places, index: b.index, uv: { count: n, getX: (i) => b.uv[i * 2]! / 65535, getY: (i) => b.uv[i * 2 + 1]! / 65535 },
    kind: (i) => b.places[i * 4 + 3]! > 32767 ? 4 : (b.joints[i * 4]! >> 7) + (b.joints[i * 4 + 1]! > 127 ? b.joints[i * 4]! > 127 ? 1 : 3 : 0) };
};

test("the shut lids of every library body show its own clean skin, one low line of lashes and nothing of the open eye", async () => {
  const people = withChildren(await readPeople((await loadPeopleFile("people"))!));
  assert.ok(people.persons.length >= 46);
  let lashed = 0;
  for (const { id, sex } of people.persons) {
    const raw = nearChild(id, await readNear((await loadPeopleFile(fileOf(id)))!), people.joints), tall = sex === "m";
    const metrics = measureResident(id, raw, tall), face = faceOf(raw), made = lidPicture(face, metrics);
    assert.ok(made, `${id}: no eye found`);
    const { opening: o, uv } = made, middle = lidCurves(o, o.mid);
    assert.ok(o.half > .5 && o.half < 1 && o.top > .08 && o.top < .45 && o.low < -.2 && o.low > -.45, `${id}: ${JSON.stringify(o)}`);
    // The skin starts past the painted lashes, and the lashes of the shut eye lie at the lower edge.
    assert.ok(middle.clean >= o.top + .1 && middle.bare <= o.low - .1 && middle.edge < o.low + (o.top - o.low) * .15, `${id}: ${JSON.stringify(middle)}`);
    // Where the picture holds the eye: the disc of the ball and all that the opening shows. No corner of a lid may ask for it.
    const ball = { u0: 9, u1: -9, v0: 9, v1: -9 };
    for (let i = 0; i < face.uv.count; i++) if (face.kind(i) === 4) {
      ball.u0 = Math.min(ball.u0, face.uv.getX(i)); ball.u1 = Math.max(ball.u1, face.uv.getX(i)); ball.v0 = Math.min(ball.v0, face.uv.getY(i)); ball.v1 = Math.max(ball.v1, face.uv.getY(i));
    }
    let shown = 0;
    for (let i = 0; i < face.uv.count; i++) {
      if (face.kind(i) !== 4) continue;
      const x = (Math.abs(face.places[i * 3]!) - o.x) / o.r, y = (face.places[i * 3 + 1]! - o.y) / o.r, k = lidCurves(o, x);
      if (Math.abs(x - o.mid) > o.half || y > k.up || y < k.down) continue;
      shown++;
      for (const at of [0, 2]) {
        const u = uv[i * 4 + at]!, v = uv[i * 4 + at + 1]!;
        assert.ok(u < ball.u0 || u > ball.u1 || v < ball.v0 || v > ball.v1, `${id}: a shut lid shows the eye at ${x.toFixed(2)}, ${y.toFixed(2)}`);
      }
    }
    assert.ok(shown > 20, `${id}: only ${shown} corners of the ball under the lids`);

    // The hairs of the open upper lid go away with it, whole and on both eyes; the fringe and the glasses stay.
    const hairs = upperLashes(face, o), left = hairs.filter((i) => face.places[i * 3]! > 0).length;
    if (process.env.LIDS) console.log(id, hairs.length, left);
    lashed += Number(hairs.length > 0);
    assert.ok(!hairs.length || hairs.length < 240 && left * 2 === hairs.length, `${id}: ${hairs.length} corners of lashes, ${left} on the left`);

    const gone = new Set(hairs);
    for (let i = 0; i < face.index.length; i += 3) assert.ok([1, 2].every((k) => gone.has(face.index[i]!) === gone.has(face.index[i + k]!)), `${id}: a torn lash`);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(raw.places, 4, true)); g.setAttribute("uv", new BufferAttribute(raw.uv, 2, true));
    g.setAttribute("joints", new BufferAttribute(raw.joints, 4)); g.setIndex(new BufferAttribute(raw.index, 1));
    const material = new RawShaderMaterial({ vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true), uniforms: { nearSpan: { value: raw.span } } });
    const eyelids = { value: 1 };
    clothes(new Mesh(g, material), { value: 1 }, tall, { value: 0 }, eyelids, undefined, metrics);
    assert.equal(material.uniforms["eyelids"], eyelids);
    assert.equal(g.getAttribute("lid")?.count, raw.places.length / 4, id);
    for (const part of ["shutLid(j.x,p,lidN);", "body(p,lidN,j,weights,P,N)", "vStrand=lid;", "if(lid.x>.99 && lid.y>.99) p=vec3(0.,"]) assert.ok(material.vertexShader.includes(part), `${id}: ${part}`);
    assert.ok(material.fragmentShader.includes("if(eyelids>.5 && (vKind==0 || vKind==4)") && material.fragmentShader.includes("if(vKind==4) cover=1.;") && material.fragmentShader.includes("c=mix(c,lid*vInk[0],cover);"), id);
    // Hair that takes the place of a cap must leave the lids alone: painted lashes count as hair in the picture.
    assert.ok(material.fragmentShader.includes("skin=max(skin,cover);"), id);
    g.dispose(); material.dispose();
  }
  assert.ok(lashed >= 15, `${lashed} bodies with lashes of hair`);
}, 60_000);
