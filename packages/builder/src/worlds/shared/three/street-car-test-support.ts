// The traffic test measures the same loaded geometry as the close view, including the mirror stalks.
import { loadCarModel } from "./street-car-models.ts";
import type { StreetCarId } from "./street-car-catalog.ts";

export { drivingType } from "./street-car-drive.ts";

export async function vehicleBounds(id: StreetCarId) {
  const { body, glass } = await loadCarModel(id, "close", true);
  try {
    const positions = [body, glass].flatMap(mesh => mesh ? [mesh.getAttribute("position")] : []);
    let width = 0, length = 0;
    for (const p of positions) for (let i = 0; i < p.count; i++) {
      length = Math.max(length, Math.abs(p.getZ(i)));
      if (p.getY(i) < .78) width = Math.max(width, Math.abs(p.getX(i)));
    }
    const parts = [{ x: 0, z: 0, width, length }];
    for (const side of [-1, 1]) {
      let left = Infinity, right = -Infinity, front = -Infinity, back = Infinity;
      for (const p of positions) for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        if (y < .72 || y > 1.55 || side * x <= width + .004) continue;
        left = Math.min(left, x); right = Math.max(right, x);
        back = Math.min(back, z); front = Math.max(front, z);
      }
      if (left <= right) parts.push({ x: (left + right) / 2, z: (back + front) / 2, width: (right - left) / 2, length: (front - back) / 2 });
    }
    return parts;
  } finally { body.dispose(); glass?.dispose(); }
}
