import { expect, it } from "vitest";
import { groundDetailedFragmentShader } from "../../../shared/three/index.ts";
import { doralLawnGround } from "./city-doral-lawn.ts";

it("puts Doral's lawns into the detailed ground shader and says so when the shader changed", () => {
  const patched = doralLawnGround(groundDetailedFragmentShader);
  expect(patched).toContain("c=doralLawn(albedo,p);");
  expect(patched).toContain("float swath=dot(m,");
  expect(patched).toContain("c=courtFinish(albedo,p);");
  expect(patched).toContain("c=bunkerFinish(albedo,p*2.4);");
  expect(patched).toContain("if(!turf&&!courtPaint&&!sandBed&&ancientMaterial<2.5)c=sampleGroundSurface(");
  expect(() => doralLawnGround(patched.replace("void main", "void other"))).toThrow(/no longer holds/);
});
