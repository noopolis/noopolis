import { Color, MeshStandardMaterial, Texture } from "three";
import { expect, test } from "vitest";
import { clubhouseShell } from "./doral-clubhouse.ts";
import { WALL_ILLUMINATION, WALL_SKY } from "./doral-court-light.ts";
import { doralNight } from "./doral-film-tone.ts";
import { applyFilmicPbr } from "./venue-glb-env.ts";

test("at 22:10 the baked court and unbaked wing shade the same wall within 15 percent", () => {
  const wing = clubhouseShell(), court = new MeshStandardMaterial(), lm = new Texture();
  const original = doralNight.value;
  try {
    doralNight.value = 1;
    applyFilmicPbr(court, null, { exterior: true, detailed: { value: 1 }, light: { value: new Color(.07, .11, .2) } }, .55, lm, 1.7, .075);
    for (const material of [wing.material, court]) {
      const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#define STANDARD\n#include <common>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>" };
      material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], {} as Parameters<typeof material.onBeforeCompile>[1]);
      expect(shader.uniforms).toHaveProperty("uDoralNight", doralNight);
      expect(shader.fragmentShader).toMatch(/^#define STANDARD/m);
      expect(shader.fragmentShader).toContain(WALL_ILLUMINATION);
      expect(shader.fragmentShader).toContain(material === court ? "nightWall(diffuseColor.rgb)" : "nightWall(gl_FragColor.rgb)");
      if (material === court) {
        expect(shader.vertexShader).toContain("vCourtM =");
        expect(shader.fragmentShader).toContain("mix(gl_FragColor.rgb, night, smoothstep(.08, .99, uDoralNight))");
        expect(shader.fragmentShader).toContain("courtFalloff(lantern, 7.)");
        expect(shader.fragmentShader).toContain("openRoom");
      }
    }
    const plaster = new Color(0xeee7d7).toArray();
    const stone = new Color(0xf1eadc).toArray();
    for (const [i, gain] of WALL_SKY.entries()) {
      const wall = plaster[i]! * gain, front = stone[i]! * gain;
      expect(Math.abs(front - wall) / wall).toBeLessThan(.15);
    }
  } finally {
    doralNight.value = original;
    wing.geometry.dispose(); wing.material.dispose(); court.dispose(); lm.dispose();
  }
});
