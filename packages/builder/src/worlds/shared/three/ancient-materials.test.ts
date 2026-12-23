import { describe, expect, it } from "vitest";
import { ancientFinishId } from "../layout/index.ts";
import { ancientFinishChunk } from "./ancient-finish-chunks.ts";
import { ancientGroundChunk, ancientUniforms } from "./ancient-ground-chunks.ts";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";
import { groundDetailedFragmentShader, groundFragmentShader, groundTerrainFragmentShader } from "./ground-shader.ts";
import { paintingFragmentShader } from "./painting-shader.ts";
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
    expect(sceneFragmentShader).toContain("vec3 lamps=ancient ? vec3(.42,.33,.26)*(.58+.18*clamp(N.y,0.,1.))");
    expect(sceneFragmentShader).toContain("sunAmbient*mix(1.,.18,clamp(nightGlow,0.,1.))");
    expect(sceneFragmentShader).toContain("if(indoorLit<-0.5 && lampFlag<0.5) c*=mix(vec3(1.),vec3(.48,.42,.36),clamp(nightGlow,0.,1.));");
    expect(paintingFragmentShader).toContain("if(indoor && !room && nightGlow>0.) lit*=mix(vec3(1.),vec3(.48,.42,.36),clamp(nightGlow,0.,1.));");
  });

  it("assigns negative indoorPass to enclosed interior models without altering outdoor or cutaway passes", () => {
    const materials = new SceneMaterials();
    expect(materials.model(false, "solid").uniforms["indoorPass"]?.value).toBe(0);
    expect(materials.model(false, "solid", 1, true).uniforms["indoorPass"]?.value).toBe(1);
    expect(materials.model(false, "solid", 1, "enclosed").uniforms["indoorPass"]?.value).toBe(-1);
    materials.dispose();
  });

  it("selects the Campanian room before modern shelves and keeps closed boards opaque", () => {
    for (const src of [facadeFragmentShader, facadeDetailedFragmentShader]) {
      expect(src).toContain("if(pompeii && style < 3.5)");
      expect(src).toContain("!(pompeii&&shutterClosed)");
      const room = src.slice(src.indexOf("vec3 interiorWindow("));
      expect(room.indexOf("return pompeianInterior(")).toBeGreaterThan(0);
      expect(room.indexOf("return pompeianInterior(")).toBeLessThan(room.indexOf("roomKind("));
    }
  });

  it("skips modern surface layers and follows the signed gauge in both street programs", () => {
    expect(facadeDetailedFragmentShader).toContain("ancientMaterial>2.5?albedo:sampleWallSurface(");
    expect(groundDetailedFragmentShader).toContain("if(ancientMaterial<2.5)c=sampleGroundSurface");
    for (const src of [groundFragmentShader, groundTerrainFragmentShader, groundDetailedFragmentShader]) {
      expect(src).toContain("lavaHash(cell + 71.29)");
      expect(src).toContain("abs(wheelOffset) - .5");
      expect(src).toContain("code == 19. ? .83 + .68 * lowSun : code == 14.");
      expect(src).toContain("lowSun * aggregate");
    }
  });

  it("smooths high-quality shadows on near Campanian ground only", () => {
    for (const src of [groundFragmentShader, groundTerrainFragmentShader, groundDetailedFragmentShader]) {
      expect(src).toContain("sunSmoothGround=ancientMaterial>2.5&&px<.08;");
      expect(src).toContain("wx[i]*wy[j]*step(ref,depth)");
    }
  });

  it("scales screen-space derivatives before crossing so close-up vertical faces keep true normals", () => {
    expect(sceneFragmentShader).toContain("cross(dFdx(lightPoint)*512.,dFdy(lightPoint)*512.)");
    for (const src of [facadeFragmentShader, facadeDetailedFragmentShader]) {
      expect(src).toContain("cross(dFdx(point)*512.,dFdy(point)*512.)");
    }
    expect(groundFragmentShader).toContain("cross(dFdx(world)*512.,dFdy(world)*512.)");
  });

  it("draws Roman tegulae and imbrices on tagged terracotta and shallow Campanian roofs while keeping Rome/Athens terraces", () => {
    expect(sceneFragmentShader).toContain("vec3 ancientRoofTiles(vec3 base, vec3 p, vec3 N)");
    expect(sceneFragmentShader).toContain("ink=ancientRoofTiles(ink,lightPoint,N)");
    expect(sceneFragmentShader).toContain("float imbrexCrest");
    expect(sceneFragmentShader).toContain("if ((pitched && terracotta) || (ancientMaterial > 2.5 && N.y > 0.65 && terracotta))");
    expect(sceneFragmentShader).toContain("if (N.y >= 0.992 && terracotta)");
  });

  it("keeps Nocera tuff warm, separates yellow tuff vittatum, multi-scale brick, polychrome marble and troweled plaster", () => {
    expect(sceneFragmentShader).not.toContain("vec3(.89,.94,1.04)");
    expect(sceneFragmentShader).toContain("vec3(1.07, 1.00, .89)");
    expect(sceneFragmentShader).toContain("vec2(.26, .125)");
    expect(sceneFragmentShader).toContain("float biped =");
    expect(sceneFragmentShader).toContain("float kindIdx = mod(sc.x + 2. * sc.y, 4.)");
    expect(sceneFragmentShader).toContain("float trowel =");
    expect(sceneFragmentShader).toContain("float bandY = mod(p.y + seed * .19, .68)");
  });

  it("uses warm dusty Vesuvian basalt and softer abraded wheel ruts on Pompeii ground", () => {
    for (const src of [groundFragmentShader, groundTerrainFragmentShader, groundDetailedFragmentShader]) {
      expect(src).toContain("mix(vec3(0.86, 0.83, 0.78), vec3(1.14, 1.07, 0.96)");
      expect(src).toContain("stone *= 1.0 - .23 * trough * wear");
      expect(src).not.toContain("(.25 * lip - .51 * trough)");
    }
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

  it("draws Pompeii's closer ground and brown tuff in the detailed look only", () => {
    const materials = new SceneMaterials(), ground = materials.ground(false);
    for (const [profile, detailed, value] of [[3, false, 3], [3, true, 3.5], [1, true, 1], [2, true, 2], [0, true, 0]] as const) {
      materials.setAncientMaterial(profile, detailed);
      expect(ground.uniforms["ancientMaterial"]?.value, `${profile}, ${detailed}`).toBe(value);
    }
    materials.dispose();
    expect(ancientUniforms).toContain("bool pompeiiDetailed() { return ancientMaterial > 3.25; }");
    // Each use of the new ground stands behind the look; the colours of the soil on the other side are the ones it had.
    const body = ancientGroundChunk.slice(ancientGroundChunk.indexOf("vec3 ancientGround("));
    for (const call of ["sarnoFields(c,", "cartRuts(p,"]) for (const line of body.split("\n")) {
      if (line.includes(call)) expect(line).toMatch(/if \((lifelike|pompeiiDetailed\(\))\)/);
    }
    expect(body).toContain("if (lifelike && px < .05)");
    expect(body).toContain("mix(vec3(.52,.43,.33), vec3(.70,.61,.49), dust)");
    expect(ancientFinishChunk).toContain(`kind = pompeiiDetailed() ? ${ancientFinishId.greyTuff}. : ${ancientFinishId.yellowTuff}.;`);
  });
});
