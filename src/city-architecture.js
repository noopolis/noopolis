import { BUILDING_USES } from "./model.js";

export function buildingUse(team) {
  if (Object.hasOwn(BUILDING_USES, team.buildingUse)) return team.buildingUse;
  // Imported designs can carry only the public name and the organization roster.
  const uses = [
    ["press", /\b(newsroom|newspaper|ledger)\b/i],
    ["market", /\bmarket\b/i],
    ["depot", /\b(transit|depot)\b/i],
    ["library", /\blibrary\b/i],
    ["workshop", /\b(repair|workshop|works)\b/i],
  ];
  return uses.find(([, pattern]) => pattern.test(team.name))?.[0] || "office";
}

export function workplaceDetails(m, p, w, d, roofY) {
  const x = p.x,
    z = p.z,
    front = -p.side,
    fz = z + (front * d) / 2;
  switch (p.use) {
    case "market": {
      const stripes = ["#b8604b", "#f1d39b"];
      for (let i = 0; i < 9; i++) {
        const xx = x - w * 0.45 + (i + 0.5) * w * 0.1;
        m.face(
          [
            [xx - w * 0.05, 1.78, fz],
            [xx + w * 0.05, 1.78, fz],
            [xx + w * 0.05, 1.34, fz + front * 1.16],
            [xx - w * 0.05, 1.34, fz + front * 1.16],
          ],
          stripes[i % 2],
        );
        m.box(xx, 1.12, fz + front * 1.15, w * 0.1, 0.23, 0.08, stripes[i % 2]);
      }
      for (const side of [-1, 1]) {
        m.box(x + side * w * 0.39, 0.33, fz + front * 1.07, 0.1, 0.99, 0.1, "#7e6652");
        m.box(x + side * 1.64, 0.34, fz + front * 0.6, 1.12, 0.44, 0.52, "#b78b5d");
        for (let i = 0; i < 4; i++)
          m.crown(
            x + side * 1.64 - 0.39 + i * 0.23,
            0.76,
            fz + front * 0.62,
            0.13,
            0.18,
            side < 0 ? "#ae7250" : "#85a266",
          );
      }
      m.roof(x, roofY + 0.15, z, w + 0.22, 1.06, d + 0.24, "#a56750", "#d2ac81", 0.69);
      break;
    }
    case "depot": {
      for (let i = -1; i <= 1; i++) {
        const bay = x + i * 1.54;
        m.box(bay, 0.36, fz + front * 0.06, 1.32, 1.58, 0.15, "#637a78");
        m.box(bay, 0.35, fz + front * 0.17, 0.95, 0.5, 0.59, "#d39e61");
        m.box(bay, 0.84, fz + front * 0.17, 0.83, 0.4, 0.58, "#638d91");
        m.box(bay, 1.23, fz + front * 0.17, 0.89, 0.12, 0.64, "#e4ca9a");
      }
      m.roof(x, roofY + 0.12, z, w + 0.35, 1.12, d + 0.4, "#678e8b", "#b9b69b");
      m.box(x, roofY + 1.12, z, w * 0.77, 0.3, 0.69, "#a4c1b6");
      break;
    }
    case "library": {
      const xx = x - w * 0.28,
        tz = z + front * 0.3,
        top = roofY + 2.79;
      m.box(xx, roofY + 0.1, tz, 1.71, 2.3, 1.63, "#d8be93");
      m.box(xx, roofY + 2.28, tz, 1.92, 0.25, 1.84, "#ead4ab");
      m.roof(xx, roofY + 2.52, tz, 2.03, 1.12, 1.99, "#698582", "#bba779", 0.94);
      m.box(xx, top + 0.85, tz, 0.11, 0.7, 0.11, "#bcaa74");
      for (const side of [-1, 1]) {
        m.box(xx, roofY + 1.15, tz + side * 0.83, 0.79, 0.79, 0.09, "#f5e5b7");
        m.box(xx, roofY + 1.5, tz + side * 0.895, 0.06, 0.28, 0.045, "#565d52");
        m.box(xx + 0.11, roofY + 1.49, tz + side * 0.895, 0.25, 0.06, 0.045, "#565d52");
        m.box(x + side * 0.98, 0.32, fz + front * 0.64, 0.2, 1.54, 0.19, "#dfc79f");
      }
      m.roof(x, 1.83, fz + front * 0.36, 2.57, 0.59, 1.17, "#7c8c7f", "#e1c59d");
      break;
    }
    case "workshop": {
      for (let i = -1; i <= 1; i++) {
        const xx = x + i * 1.58,
          z0 = z - d * 0.49,
          z1 = z + d * 0.49;
        m.face(
          [
            [xx - 0.78, roofY + 0.22, z0],
            [xx + 0.78, roofY + 1.05, z0],
            [xx + 0.78, roofY + 1.05, z1],
            [xx - 0.78, roofY + 0.22, z1],
          ],
          "#9caaa2",
        );
        m.box(xx + 0.75, roofY + 0.19, z, 0.095, 0.86, d * 0.98, "#78989b");
      }
      const xx = x + w * 0.36,
        zz = z - front * d * 0.34;
      m.box(xx, roofY + 0.13, zz, 0.66, 2.82, 0.69, "#ac6f58");
      m.box(xx, roofY + 2.92, zz, 0.82, 0.21, 0.85, "#d3ad86");
      m.ground(xx, zz, 0.45, 0.48, roofY + 3.14, "#735e52");
      break;
    }
    case "press": {
      const xx = x + w * 0.23,
        zz = z - d * 0.2;
      m.box(xx, roofY + 0.12, zz, 0.48, 0.67, 0.47, "#a7aba0");
      m.box(xx, roofY + 0.78, zz, 0.115, 2.12, 0.115, "#667d79");
      for (let i = 0; i < 3; i++) m.box(xx, roofY + 1.55 + i * 0.44, zz, 1.27 - i * 0.27, 0.07, 0.08, "#b4c2ae");
      m.box(x, 0.32, fz + front * 1.16, 0.88, 0.93, 0.63, "#6e9990");
      m.box(x, 1.24, fz + front * 1.16, 1.03, 0.12, 0.74, "#b9c9ad");
      m.box(x, 0.78, fz + front * 1.49, 0.56, 0.37, 0.03, "#e9d5ac");
      break;
    }
  }
}
