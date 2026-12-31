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

it("filters the grain on the court and keeps both line paint and broad reflections out of it", () => {
  const patched = doralLawnGround(groundDetailedFragmentShader);
  const surface = patched.slice(patched.indexOf("vec3 courtFinish"), patched.indexOf("vec3 bunkerFinish"));
  expect(surface).toContain("smoothstep(.004,.016,footprint)");
  expect(surface).toContain("if(paint.r>.47)return paint");
  expect(surface).not.toContain("scuff");
  expect(patched).toContain("if(!courtPaint&&obs>.001");
  expect(patched).toContain("(code>5.5&&code<6.5)||(code>9.5&&code<14.5&&abs(code-13.)>.5)");
  expect(patched).toContain("vec3(1.10,.99,.81)*dot(lit,vec3(.3,.6,.1)),sunGrade.y*(1.-nightGlow)");
});
