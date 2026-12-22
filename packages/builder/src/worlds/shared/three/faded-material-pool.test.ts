import assert from "node:assert/strict";
import { test } from "vitest";
import { SceneMaterials } from "./scene-material.ts";
import { StoreySections } from "./storey-section.ts";

test("SceneMaterials.faded() pools clones per frame and disposes idle transient sources", () => {
  const materials = new SceneMaterials();
  const base = materials.facade(false, true);
  const baseCount = materials.materialCount();

  // Sweep 200 distinct continuous fade values across 200 frames: live material count stays O(1).
  for (let i = 1; i <= 200; i++) {
    materials.begin({ gain: [1, 1, 1], glow: 0 });
    const share = (i % 99) / 100;
    const f = materials.faded(base, share);
    assert.equal(f.uniforms["lodFade"]?.value, share);
  }
  assert.ok(materials.materialCount() <= baseCount + 4, `faded material pool grew unbounded (${materials.materialCount()} vs base ${baseCount})`);

  // Transient source materials disposed after 2 idle frames (no stale clones retained forever).
  let disposedClones = 0;
  for (let c = 0; c < 15; c++) {
    materials.begin({ gain: [1, 1, 1], glow: 0 });
    const transient = base.clone();
    const faded = materials.faded(transient, 0.35);
    const origDispose = faded.dispose.bind(faded);
    faded.dispose = () => { disposedClones++; origDispose(); };
    transient.dispose();
  }
  materials.begin({ gain: [1, 1, 1], glow: 0 });
  materials.begin({ gain: [1, 1, 1], glow: 0 });
  assert.equal(disposedClones, 15, "every transient faded clone must be disposed once idle");
  assert.equal(materials.materialCount(), baseCount, "material count returns cleanly to baseline after idle frames");
  materials.dispose();
});

test("cutaways of a fading tile go when its pooled clone goes", () => {
  const materials = new SceneMaterials(), sections = new StoreySections();
  let live = 0;
  for (let fade = 0; fade < 20; fade++) {
    materials.begin({ gain: [1, 1, 1], glow: 0 });
    sections.begin();
    for (const cut of sections.materials(materials.faded(materials.facade(), .5), 3)) {
      live++;
      cut.addEventListener("dispose", () => { live--; });
    }
    materials.begin({ gain: [1, 1, 1], glow: 0 });
    materials.begin({ gain: [1, 1, 1], glow: 0 });
  }
  assert.equal(live, 0, `${live} cutaway materials outlived their faded source`);
  sections.dispose();
  materials.dispose();
});
