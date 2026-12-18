import { describe, expect, it } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { groundDetailedFragmentShader, groundFragmentShader, groundTerrainFragmentShader } from "./ground-shader.ts";
import { SceneMaterials } from "./scene-material.ts";
import { sceneFragmentShader } from "./shader-chunks.ts";

describe("ancient material shaders and lifecycle", () => {
  it("guards ancient material paths behind ancientMaterial > .5 in ground, facade and scene shaders", () => {
    for (const src of [groundFragmentShader, groundTerrainFragmentShader, groundDetailedFragmentShader]) {
      expect(src).toContain("uniform float ancientMaterial;");
      expect(src).toContain("if(ancientMaterial>.5&&!(code>.5&&code<1.5))");
      expect(src).toContain("ancientGround(c,code,u,p,px,n,groundN)");
    }
    for (const src of [facadeFragmentShader, facadeDetailedFragmentShader]) {
      expect(src).toContain("uniform float ancientMaterial;");
      expect(src).toContain("ancientWallSurface(");
    }
    expect(sceneFragmentShader).toContain("uniform float ancientMaterial;");
    expect(sceneFragmentShader).toContain("if(ancientMaterial>.5 && isTraffic<.5 && lampFlag<.5 && indoorLit<.5 && roofCover<.5)");
    expect(sceneFragmentShader).toContain("ancientModelSurface(ink,lightPoint,N)");
  });

  it("allocates ancientTile lazily only when an ancient city profile is active and disposes it cleanly", () => {
    const materials = new SceneMaterials();
    const ground = materials.ground(false);
    expect(ground.uniforms["ancientMaterial"]?.value).toBe(0);
    expect(ground.uniforms["ancientTile"]?.value).toBeNull();

    materials.setAncientMaterial(0);
    expect(ground.uniforms["ancientTile"]?.value).toBeNull();

    materials.setAncientMaterial(1);
    const tile = ground.uniforms["ancientTile"]?.value;
    expect(tile).not.toBeNull();
    expect(ground.uniforms["ancientMaterial"]?.value).toBe(1);

    // Switching to Athens reuses the same tile without re-allocating.
    materials.setAncientMaterial(2);
    expect(ground.uniforms["ancientTile"]?.value).toBe(tile);
    expect(ground.uniforms["ancientMaterial"]?.value).toBe(2);

    materials.setAncientMaterial(3);
    expect(ground.uniforms["ancientTile"]?.value).toBe(tile);
    expect(ground.uniforms["ancientMaterial"]?.value).toBe(3);

    materials.dispose();
    expect(ground.uniforms["ancientTile"]?.value).toBeNull();
  });
});
