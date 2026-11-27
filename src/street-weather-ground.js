// Rain pools on visible ground. Test the camera ray from each pool against
// nearby buildings so a projection onto the street cannot paint a roof.
export function streetWeatherGround(city, ground) {
  let oldX, oldZ, covers;
  const cell = 16;
  return camera => {
    const dx = camera.front[0] / Math.max(.01, camera.front[1]);
    const dz = camera.front[2] / Math.max(.01, camera.front[1]);
    if (oldX !== dx || oldZ !== dz) {
      covers = new Map();
      for (const b of city.buildings.values()) {
        if (b.kind === "park" || !b.shell) continue;
        const top = (city.mesh.owners.get(b.id)?.max[1] ?? b.shell.base + b.shell.height) - ground;
        const l = b.x - b.shell.width / 2, r = b.x + b.shell.width / 2;
        const back = b.z - b.shell.depth / 2, front = b.z + b.shell.depth / 2;
        const box = { l, r, back, front, top };
        for (let i = Math.floor((l - Math.max(0, top * dx)) / cell); i <= Math.floor((r - Math.min(0, top * dx)) / cell); i++)
          for (let j = Math.floor((back - Math.max(0, top * dz)) / cell); j <= Math.floor((front - Math.min(0, top * dz)) / cell); j++) {
            const key = i + "/" + j;
            if (!covers.has(key)) covers.set(key, []);
            covers.get(key).push(box);
          }
      }
      oldX = dx; oldZ = dz;
    }
    return (x, z) => {
      for (const b of covers.get(Math.floor(x / cell) + "/" + Math.floor(z / cell)) || []) {
        if ((!dx && (x < b.l || x > b.r)) || (!dz && (z < b.back || z > b.front))) continue;
        const entryX = dx ? ((dx > 0 ? b.l : b.r) - x) / dx : -Infinity;
        const exitX = dx ? ((dx > 0 ? b.r : b.l) - x) / dx : Infinity;
        const entryZ = dz ? ((dz > 0 ? b.back : b.front) - z) / dz : -Infinity;
        const exitZ = dz ? ((dz > 0 ? b.front : b.back) - z) / dz : Infinity;
        if (Math.max(0, entryX, entryZ) <= Math.min(b.top, exitX, exitZ)) return false;
      }
      return true;
    };
  };
}
