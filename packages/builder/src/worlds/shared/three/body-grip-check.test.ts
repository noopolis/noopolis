import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { checkCuff, checkGrip, gripAngles } from "./body-grip-test-support.ts";

const rest = () => Array.from({ length: 15 }, () => [0, 0, 0, 1]);
const web = { areaRatio: .719, extraFold: 16.28, fold: 33.51 };

describe("recorded hand envelope", () => {
  it("accepts rest and both signs of a thumb turn", () => {
    const pose = rest();
    checkGrip(pose, web, "light");
    pose[12] = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), .1).toArray();
    const angles = gripAngles(pose);
    pose[12] = pose[12]!.map(v => -v);
    expect(gripAngles(pose)).toEqual(angles);
    checkGrip(pose, web, "near");
  });

  it("rejects the folded thumb even if all the pads touch", () => {
    const pose = rest();
    pose[13] = new Quaternion().setFromAxisAngle(new Vector3(.193, -.913, -.359).normalize(), 2.84).toArray();
    expect(() => checkGrip(pose, web, "near")).toThrow("joint range");
    expect(() => checkGrip(rest(), { ...web, areaRatio: .063 }, "near")).toThrow("compression");
    expect(() => checkGrip(rest(), { ...web, extraFold: 140 }, "light")).toThrow("fold");
  });

  it("checks each finger and the light mesh separately", () => {
    for (let i = 0; i < 15; i++) {
      const pose = rest();
      pose[i] = [0, 0, 1, 0];
      expect(() => checkGrip(pose, web, "near")).toThrow("joint range");
    }
    checkGrip(rest(), { ...web, extraFold: 40 }, "near");
    expect(() => checkGrip(rest(), { ...web, extraFold: 40 }, "light")).toThrow("fold");
    expect(() => checkGrip(rest(), { ...web, fold: NaN }, "near")).toThrow("fold");
    expect(() => gripAngles(rest().slice(1))).toThrow("five fingers");
    expect(() => gripAngles(rest().fill([0, 0, 0, 0]))).toThrow("unit xyzw");
  });
});

it("measures sleeve and hand centres even when the wrist joint itself is on axis", () => {
  const wrist = new Vector3(13, 17, 200), elbow = new Vector3(13, 17, 0);
  const circle = (offset: number, depth: number) => [0, .9, 2, 3.1, 4.5, 6].map(a =>
    new Vector3(13 + offset + 30 * Math.cos(a), 17 + 30 * Math.sin(a), depth));
  expect(checkCuff(elbow, wrist, circle(2, 206), circle(-1, 175))).toBeCloseTo(3);
  expect(() => checkCuff(elbow, wrist, circle(44, 206), circle(0, 175))).toThrow("6 mm");
  expect(() => checkCuff(elbow, wrist, circle(4, 206), circle(-4, 175))).toThrow("6 mm");
  expect(() => checkCuff(elbow, wrist, [], [])).toThrow("section");
});
