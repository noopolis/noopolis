import { Color, MeshStandardMaterial } from "three";
import { expect, test } from "vitest";
import { nightFinish, outdoorGain } from "./doral-night.ts";
import { applyDoralPhotoTone } from "./doral-photo-tones.ts";

test("the photographic landscape follows dusk without a daylight floor", () => {
  expect(outdoorGain(.93, 0)).toBe(1);
  const levels = Array.from({ length: 11 }, (_, i) => outdoorGain(.93 - .067 * i, i / 10));
  expect(levels.at(-1)).toBeLessThan(.16);
  expect(levels.every((v, i) => v > 0 && (i === 0 || v < levels[i - 1]!))).toBe(true);
});

test("trunks and crowns share the same light and unlit surfaces dim separately", () => {
  expect(nightFinish("miami-sky", "horizonflatcanopy", "base")).toContain("uDoralNight");
  const trunk = nightFinish("royal-palm-a", "palm_bark", "base");
  expect(trunk).toContain("towardsLamp");
  expect(trunk).toContain("nearLamp = 1.0 - smoothstep");
  expect(trunk).toContain("spot = nearLamp *");
  expect(trunk).toContain("groupDistance");
  expect(nightFinish("lion-fountain", "bowl", "fountain_stone")).toContain("dot(reliefN, normalize(toward))");
  const crown = nightFinish("date-palm", "palm_leaves", "foliage");
  expect(crown.endsWith(trunk)).toBe(true);
  expect(crown).toContain("transmitted");
  expect(nightFinish("date-palm", "trunk part", "base")).toContain("strand");
  expect(nightFinish("doral-arrival-details", "arrival_palmbark", "arch")).toEqual(trunk);
  expect(nightFinish("doral-arrival-details", "arrival_stampedconcrete", "arrival_road")).toContain("nightMix");
  expect(nightFinish("doral-arrival-houses", "house_stucco", "base")).toContain("uDoralNight");
  expect(nightFinish("doral-arrival-houses", "house_pane", "room_glass")).toBe("");
});

test("the shaded cream finish warms only the plaster at dusk and keeps shop stucco cream", () => {
  const cream = nightFinish("doral-arrival-houses", "house_stucco_shop", "base");
  expect(cream).toContain("vec3(0.67, 0.64, 0.39)");
  expect(cream).toContain("smoothstep(.30, .82, uDoralSunStrength)");
  expect(nightFinish("doral-arrival-houses", "house_frame", "base")).not.toContain("dusk");
  const shop = new MeshStandardMaterial({ name: "House_Stucco_Shop", color: new Color(1, 1, 1) });
  applyDoralPhotoTone(shop, "doral-arrival-houses");
  expect(shop.color.r).toBeGreaterThan(shop.color.g);
  expect(shop.color.g).toBeGreaterThan(shop.color.b);
  shop.dispose();
});
