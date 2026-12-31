import assert from "node:assert/strict";
import { test } from "vitest";
import { BufferAttribute, BufferGeometry, Mesh, RawShaderMaterial } from "three";
import { clothes } from "./flat-apparel.ts";
import { lidCurves, lidLift, lidPicture, upperLashes } from "./flat-lids.ts";
import { faceOf, runRule } from "./flat-rule-test-support.ts";
import { fileOf, nearChild, withChildren } from "./library/child.ts";
import { loadPeopleFile } from "./library/files-node.ts";
import { measureResident } from "./library/near.ts";
import { readNear, readPeople } from "./library/pack.ts";
import { crowdFragment, crowdVertex } from "./library/shader.ts";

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

    // The lid lies over the ball: shut, nothing of the eye or its corners stays behind the round of the ball.
    const lift = runRule(lidLift(o), ["x", "y", "z", "beside", "up", "down"], ["lift"]);
    let over = 0, pushed = 0;
    for (let i = 0; i < face.uv.count; i++) {
      if (face.kind(i) % 4 || face.places[i * 3 + 2]! < metrics.eyeZ - .06) continue;
      const x = (Math.abs(face.places[i * 3]!) - o.x) / o.r, y = (face.places[i * 3 + 1]! - o.y) / o.r, z = face.places[i * 3 + 2]!, k = lidCurves(o, x);
      if (Math.abs(x - o.mid) > o.half * .8 || y > o.top || y < o.low) continue;
      const shut = lift(x, y, z, (x - o.mid) / (o.half + .2), k.up, k.down).lift, ball = o.z + o.r * Math.sqrt(1 - x * x - y * y);
      over++; pushed += Number(shut > z + 1e-6);
      assert.ok(shut >= ball + o.r * .02, `${id}: the eyeball stands ${((ball - shut) * 1000).toFixed(2)} mm out of the shut lid at ${x.toFixed(2)}, ${y.toFixed(2)}`);
    }
    assert.ok(over > 20 && pushed > 10, `${id}: ${over} corners in the opening, ${pushed} moved`);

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
    assert.ok(material.fragmentShader.includes("if(eyelids>.5 && (vKind==0 || vKind==4)") && material.fragmentShader.includes("if(vKind==4) cover=1.;") && material.fragmentShader.includes("c=mix(c,lid,cover);"), id);
    // Hair that takes the place of a cap must leave the lids alone: painted lashes count as hair in the picture.
    assert.ok(material.fragmentShader.includes("skin=max(skin,cover);"), id);
    g.dispose(); material.dispose();
  }
  assert.ok(lashed >= 15, `${lashed} bodies with lashes of hair`);
}, 60_000);
