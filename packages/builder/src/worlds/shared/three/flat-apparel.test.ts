import assert from "node:assert/strict";
import { test } from "vitest";
import { BufferAttribute, Mesh, RawShaderMaterial, Vector3, type Object3D } from "three";
import { clothes, giveWay, skirtSeat, Spectacles } from "./flat-apparel.ts";
import { crowdFragment, crowdVertex } from "./library/shader.ts";

test("sleepwear reads the same bone indices in both solid and hair-edge passes, leaving the crowd alone", () => {
  const basis = new RawShaderMaterial({ vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) });
  const a = basis.clone(), b = basis.clone(), actor = new Mesh(undefined, [a, b]), sleeping = { value: 0 };
  const foam = { value: .65 };
  const eyelids = { value: 1 };
  clothes(actor, sleeping, true, foam, eyelids);
  sleeping.value = 1;
  for (const material of actor.material) {
    assert.equal(material.uniforms["inBed"]!.value, 1);
    assert.ok(material.vertexShader.includes("garment=vec4"));
    assert.equal(material.uniforms["lather"], foam);
    assert.equal(material.uniforms["eyelids"], eyelids);
    assert.ok(material.fragmentShader.includes("roomLight(skyWorld,N) : indoorLight(N,false)"));
    assert.ok(!material.fragmentShader.includes("cityLight(toScreen(c)"));
    assert.ok(material.vertexShader.includes("j.x>=10 && j.x<30"));
    assert.ok(material.vertexShader.includes("j.x>=34 && j.x<54"));
    assert.ok(material.fragmentShader.includes("lather*smoothstep"));
    assert.ok(material.fragmentShader.includes("*417."));
    assert.ok(material.fragmentShader.includes("stubble"));
    material.dispose();
  }
  // Bare hands under a real head: the light of the room with a lighter and a darker side.
  giveWay(actor, { value: 1 }, 1.4);
  for (const { fragmentShader } of actor.material) {
    assert.ok(fragmentShader.includes("handLight(skyWorld,N,bare) :"));
    assert.ok(fragmentShader.indexOf("vec3 handLight(") > fragmentShader.indexOf("vec3 roomLight("));
  }
  assert.equal(basis.uniforms["inBed"], undefined);
  actor.geometry.dispose(); basis.dispose();
});

test("reading glasses move with the head joint, reuse one mesh and release it", () => {
  const glasses = new Spectacles(), material = new RawShaderMaterial(), objects: Object3D[] = [];
  const data = new Int16Array(67 * 8), head = 54 * 8;
  data[head + 3] = 32767;
  const item = { at: [2, 0, 0], turn: [1, 0] } as const;
  glasses.show(objects, material, item, data, .5);
  const old = objects[0]!.matrixWorld.clone();
  data[head + 5] = 1000;
  glasses.show(objects, material, item, data, .5);
  assert.equal(objects[0], objects[1]);
  assert.ok(Math.abs(objects[0]!.matrixWorld.elements[13]! - old.elements[13]! - 2000 / 32767) < .0001);
  let freed = false;
  (objects[0] as Mesh).geometry.addEventListener("dispose", () => { freed = true; });
  glasses.dispose();
  assert.ok(freed);
  material.dispose();
});

test("foam breaks into knuckle, web and wrist patches with clear skin between them", () => {
  const material = new RawShaderMaterial({ uniforms: { nearSpan: { value: [0, 1] } } });
  const actor = new Mesh(undefined, material), geometry = actor.geometry;
  const samples = [
    [.438, 1.001, .152, 10], [.48, .949, .221, 12], [.486, .94, .182, 16],
    [.46, .988, .157, 10], [.49, .91, .245, 14], [.438, 1.001, .152, 8],
  ];
  for (const sign of [-1, 1]) {
    const xyz = samples.flatMap(([x, y, z]) => [sign * x!, y!, z!, 1]);
    const joints = samples.flatMap(([, , , j]) => [j! + (sign < 0 ? 24 : 0), 0, 0, 0]);
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(xyz), 4));
    geometry.setAttribute("joints", new BufferAttribute(new Uint8Array(joints), 4));
    clothes(actor, { value: 0 }, false);
    const mask = geometry.getAttribute("foam");
    for (const i of [0, 1, 2]) assert.ok(mask.getX(i) > .25, "missing patch " + i);
    for (const i of [3, 4, 5]) assert.equal(mask.getX(i), 0);
    geometry.deleteAttribute("foam");
  }
  geometry.dispose(); material.dispose();
});

test("the dressed resident takes light from the same windows and lamps as the room", async () => {
  const { crowdFragment, crowdVertex } = await import("./library/shader.ts");
  const material = new RawShaderMaterial({
    uniforms: { homeField: { value: null } }, vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true),
  });
  const actor = new Mesh(undefined, material);
  clothes(actor, { value: 1 }, false);
  assert.ok(material.fragmentShader.includes("homeLightAt(skyWorld,N)"));
  assert.ok(!material.fragmentShader.includes("fragColor=vec4(cityLight"));
  // Only the bare hands of the couple need the transfer used with their separate heads.
  giveWay(actor, { value: 1 }, 1.4, 9, true);
  assert.ok(material.fragmentShader.includes("float lamp=clamp(nightGlow,0.,1.)*homeLamps;"));
  assert.ok(material.fragmentShader.includes("lit=mix(toScreen(max(lit,vec3(0.)))*.8,lit*.9,lamp)+.68*lamp*(1.-lamp)"));
  assert.ok(material.fragmentShader.includes("return mix(light,lit,bare);"));
  assert.ok(material.fragmentShader.includes("handLight(skyWorld,N,bare)*.89"));
  assert.ok(material.fragmentShader.includes("vec3 light=homeLightAt(P,N);"));
  assert.ok(material.fragmentShader.indexOf("vec3 handLight(") > material.fragmentShader.indexOf("vec3 homeLightAt("));
  actor.geometry.dispose(); material.dispose();
});

test("Berlin resident style keeps exact street clothes awake, puts plain cotton nightwear and bare head in bed", async () => {
  const { crowdFragment, crowdVertex } = await import("./library/shader.ts");
  const make = (hatted: boolean, child: boolean) => {
    const material = new RawShaderMaterial({
      uniforms: { homeField: { value: null } }, vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true),
    });
    const actor = new Mesh(undefined, material);
    clothes(actor, { value: 1 }, !child, { value: 0 }, { value: 1 }, {
      metrics: {
        eyeX: .031, eyeY: child ? 1.56 : 1.64, eyeZ: .09, eyeRx: .028, eyeRy: .019,
        neckY: child ? 1.43 : 1.5, skullY: 1.65, skullZ: .02, skullR: .098, ratio: 1, ankleX: .18, child, hatted,
      },
      hair: [.16, .12, .1], shirt: [.42, .48, .54], pant: [.24, .28, .35],
    });
    return { actor, material };
  };
  const hatted = make(true, false), child = make(false, true);
  try {
    for (const { material } of [hatted, child]) {
      assert.ok(material.vertexShader.includes("if(inBed>.5 && (j.x==61 || j.x==64)){"), "awake shoes untouched");
      assert.ok(material.fragmentShader.includes("if(inBed>.5){"), "awake trousers/skirt untouched");
      assert.ok(!material.fragmentShader.includes("c.b>c.r*1.12"), "no Almagro Mara jeans override");
      assert.ok(!material.fragmentShader.includes("stubble"), "no Almagro Julian stubble override");
    }
    assert.ok(hatted.material.vertexShader.includes("float domeZ="), "hatted resident retracts cap brim in bed");
    assert.ok(hatted.material.fragmentShader.includes("vec3(0.160,0.120,0.100)*strand"), "hatted resident replaces cap with hair in bed");
    assert.ok(!child.material.vertexShader.includes("float domeZ="), "unhatted child needs no cap retraction");
  } finally {
    hatted.actor.geometry.dispose(); hatted.material.dispose();
    child.actor.geometry.dispose(); child.material.dispose();
  }
});

test("only Mara wears the same plain cloth down to the hem over leggings at night", () => {
  for (const [tall, own] of [[false, true], [true, true], [false, false]] as const) {
    const material = new RawShaderMaterial({ vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) });
    const actor = new Mesh(undefined, material);
    clothes(actor, { value: 1 }, tall, undefined, undefined, undefined, undefined, own);
    const shader = material.fragmentShader;
    if (own && !tall) {
      assert.match(shader, /if\(inBed>\.5[^{}]*\{[^{}]*vec3 nightshirt=vec3\(\.395,\.252,\.218\)/);
      assert.ok(material.vertexShader.includes("if(inBed>.5 && j.x>=60"));
      assert.ok(material.vertexShader.includes("p.y=max(lift,"));
      assert.ok(shader.includes("vUv.y>.125 && vUv.y<.17"));
      assert.ok(!shader.includes("local.z>.20 && abs(local.x)>.17"), "keep the toe cap");
      assert.ok(material.vertexShader.includes("smoothstep(.76,.93,p.y)"));
      assert.ok(shader.includes("vUv.y>.752"));
      assert.ok(shader.includes("abs(vUv.x-.5)>.21 ? leggings : nightshirt*.92"));
      assert.ok(!shader.includes("smoothstep(.435,.455,local.y)"));
      assert.ok(!shader.includes("float stripe="));
    } else {
      assert.ok(!material.vertexShader.includes("p.y=max(lift,"));
      assert.ok(!shader.includes("nightshirt"));
      assert.ok(shader.includes("float stripe="));
    }
    actor.geometry.dispose();
    material.dispose();
  }
});

test("the fitted hem tucks the night lining before skinning and rests on the seat after skinning", () => {
  for (const [tall, own] of [[false, true], [true, true], [false, false]] as const) {
    const material = new RawShaderMaterial({ vertexShader: crowdVertex(true), fragmentShader: crowdFragment(true) });
    const actor = new Mesh(undefined, material);
    clothes(actor, { value: 1 }, tall, undefined, undefined, undefined, undefined, own);
    const shader = material.vertexShader;
    const tuck = shader.indexOf("if(inBed>.5 && uv.y>.8 && abs(uv.x-.5)<.2)");
    const fold = shader.indexOf("if(hemSeat.z>0. && rearHem>0.");
    assert.equal(fold >= 0, own && !tall);
    assert.equal(tuck >= 0, own && !tall);
    if (tuck >= 0) {
      assert.ok(fold > shader.indexOf("stretched(P);") && fold < shader.indexOf("P=personAt.xyz"));
      const skin = shader.indexOf("body(p,n,j,weights,P,N)");
      assert.ok(tuck < skin && shader.slice(tuck, skin).includes("p.z-=.021"));
    }
    actor.geometry.dispose();
    material.dispose();
  }
});

test("the skirt follows the sofa and bed in body metres and releases on standing", () => {
  const seat = new Vector3(), scale = .709;
  skirtSeat(seat, { floor: -.048 * scale, front: .23, seat: .305 }, scale, scale);
  assert.ok(Math.abs(seat.x - .372) < .001 && Math.abs(seat.y - .324) < .001 && seat.z === 1);
  skirtSeat(seat, { floor: .02, seat: .305, settled: .5 }, scale, scale);
  assert.ok(Math.abs(seat.x - .558) < .001 && Math.abs(seat.y - .254) < .001);
  assert.equal(seat.z, .5);
  skirtSeat(seat, undefined, scale, scale);
  assert.equal(seat.z, 0);
});
