import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { detectGableTop, rectifyFrontEdge, sampleEquirect, type DecodedFacadePano, type TargetFrontEdge } from "./city-facades-rectify.ts";

function makeSyntheticPano(w: number, h: number, cx: number, cz: number, cyM: number, paint: (u: number, v: number) => [number, number, number]): DecodedFacadePano {
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint((x + 0.5) / w, (y + 0.5) / h);
      const i = (y * w + x) * 3;
      rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = b;
    }
  }
  return {
    meta: { id: "syn", file: "syn.jpg", lon: 4.88, lat: 52.37, zEllip: 45, surface: "W", date: "2017-03-13", overcast: true },
    w, h, rgb, cx, cz, cyM,
  };
}

describe("city-facades-rectify", () => {
  it("maps north (dx=0, dz<0, dy=0) to the centre of the equirectangular image", () => {
    const pano = makeSyntheticPano(64, 32, 0, 0, 1.5, (u, v) => [Math.round(u * 255), Math.round(v * 255), 100]);
    const [r, g] = sampleEquirect(pano, 0, 0, -10);
    assert.ok(Math.abs(r - 127.5) < 6, `expected u~0.5 (127.5), got ${r}`);
    assert.ok(Math.abs(g - 127.5) < 6, `expected v~0.5 (127.5), got ${g}`);
  });

  it("extracts brick colour, gable silhouette and verified glass alpha without flagging white trim", () => {
    // Wall running west-east at z = -10, facing south (+z) towards panos at z = 0
    const edge: TargetFrontEdge = {
      buildingIndex: 1, edgeIndex: 0,
      leftPt: [-1.5, -10], rightPt: [1.5, -10], // 7.2 m wide
      outNormal: [0, 1], flip: false, widthM: 7.2,
      roofM: () => 9.0,
    };
    // Paint brick below 10.5m, sky above 10.5m, plus two dark windows and a bright white cornice at y=9.8..10.5m
    const panos = [-1.5, 0, 1.5].map((cx) => makeSyntheticPano(256, 128, cx, 0, 1.5, (u, v) => {
      const az = (u - 0.5) * 2 * Math.PI;
      const el = (0.5 - v) * Math.PI;
      if (Math.cos(az) <= 0.1) return [210, 220, 235];
      const distZ = 10 * 2.4;
      const xM = cx * 2.4 + Math.tan(az) * distZ;
      const yM = 1.5 + Math.tan(el) * (distZ / Math.cos(az));
      if (yM > 10.5) return [215, 225, 240]; // sky
      if (yM > 9.7) return [236, 232, 224]; // white cornice
      // Two dark window openings at x in [-2.2,-0.6] and [0.6,2.2], y in [3.0, 5.5] and [6.2, 8.4]
      const inCol = (xM > -2.2 && xM < -0.6) || (xM > 0.6 && xM < 2.2);
      const inRow = (yM > 3.0 && yM < 5.5) || (yM > 6.2 && yM < 8.4);
      if (inCol && inRow) return [32, 38, 44]; // dark glass
      return [128, 88, 68]; // warm Dutch brick
    }));

    const res = rectifyFrontEdge(edge, panos, [], 16);
    assert.ok(res !== null);
    assert.ok(res.wallRgb[0] > 90 && res.wallRgb[0] < 145, `wall R ${res.wallRgb[0]}`);
    assert.ok(res.gableTopM.every((h) => h >= 9.0 && h <= 11.2), `gable tops ${res.gableTopM.join(",")}`);
    assert.ok(res.windows.length >= 2, `expected detected windows, got ${res.windows.length}`);
    // Verify alpha cleanly separates sky (0) from solid photo wall (255)
    let skyPx = 0, wallPx = 0;
    for (let i = 3; i < res.rgba.length; i += 4) {
      if (res.rgba[i] === 0) skyPx++;
      else if (res.rgba[i] === 255) wallPx++;
    }
    assert.ok(skyPx > 0 && wallPx > 0, `expected sky/wall alpha classes (${skyPx}/${wallPx})`);
  });

  it("detectGableTop returns values at or above the 3D BAG roof line", () => {
    const w = 32, h = 40, maxHM = 16;
    const rgb = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      const yM = maxHM * (1 - (y + 0.5) / h);
      for (let x = 0; x < w; x++) {
        const m = (y * w + x) * 3;
        const sky = yM > 12;
        rgb[m] = sky ? 210 : 120; rgb[m + 1] = sky ? 220 : 90; rgb[m + 2] = sky ? 235 : 70;
      }
    }
    const edge: TargetFrontEdge = {
      buildingIndex: 0, edgeIndex: 0, leftPt: [0, 0], rightPt: [2, 0], outNormal: [0, 1], flip: false, widthM: 4.8, roofM: () => 10,
    };
    const top = detectGableTop(rgb, edge, w, h, maxHM);
    assert.ok(top[16]! >= 11.2 && top[16]! <= 12.6, `expected gable top ~12m, got ${top[16]}`);
  });
});
