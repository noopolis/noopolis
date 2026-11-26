import { cityMesh } from "./city-mesh.js";
import { metropolisBuilding } from "./metropolis-buildings.js";

function tree(m, x, z, variant, roman) {
  const foliage = ["#769a74", "#739783", "#a2af74", "#588371"];
  m.oval(x + .24, .292, z + .19, .78, .49, roman ? "#bda582" : "#a0aa91", 7);
  m.box(x, .31, z, .14, .76, .14, "#8e7455");
  m.crown(x, .78, z, roman ? .43 : .79, roman ? 2.43 : 1.33, foliage[variant % foliage.length]);
}

function plaza(m, x, z, roman, seed) {
  m.ground(x, z, 10.9, 8.9, .278, roman ? "#d3b893" : "#a8be93");
  m.ground(x, z, 1.25, 8.9, .287, "#d1c7a6");
  m.ground(x, z, 10.9, 1.31, .289, "#d1c7a6");
  m.oval(x, .302, z, 1.84, 1.23, "#e6d7b9", 12);
  m.oval(x, .318, z, 1.55, .99, "#75a9a3", 12);
  m.box(x, .32, z, .41, .61, .38, "#d0b68b");
  m.oval(x, .94, z, .49, .41, "#eddbb4");
  for (const dx of [-4.3, 4.3])
    for (const dz of [-3.4, 3.4]) tree(m, x + dx, z + dz, seed, roman);
}

function vehicle(m, x, z, color, tram = false) {
  const length = tram ? 5.6 : 2.24, width = tram ? 1.22 : .96;
  m.box(x, .09, z, length * .89, .22, width * .84, "#4c5556");
  m.box(x, .28, z, length, tram ? .89 : .45, width, color);
  m.box(x - (tram ? 0 : .17), tram ? .91 : .57, z, length * (tram ? .87 : .54), .4, width * .83, "#4b6973");
  m.box(x - (tram ? 0 : .19), tram ? 1.3 : .96, z, length * (tram ? .94 : .56), .095, width * .92, "#e1d7bc");
  for (const side of [-1, 1]) {
    for (const dx of [-1, 1])
      m.box(x + dx * length * .28, .1, z + side * width * .42, .32, .28, .13, "#3e4d50");
    if (tram) for (let i = -2; i <= 2; i++)
      m.box(x + i * .84, .91, z + side * width * .43, .066, .39, .042, color);
  }
}

function canalMesh(m, city, roman) {
  const { canalX: x, canalWidth: width, blocks, streetWidth, bounds: [,, near, far] } = city;
  if (x === null) return;
  const z = (near + far) / 2;
  m.ground(x, z, width, far - near, .061, roman ? "#6ea5a0" : "#579ea5");
  for (let i = 0; i < (far - near) * 2; i++) {
    m.ground(x + ((((i * 29) % 43) / 42) - .5) * (width - 1.4),
      near + .37 + ((i * 1.43) % (far - near - .74)), .18 + i % 4 * .21, .048, .072, "#8cbab2");
  }
  for (const side of [-1, 1])
    m.box(x + side * (width / 2 + .09), .04, z, .47, .28, far - near, "#d7c6a9");
  for (const zz of new Set(blocks.flatMap(b => [-1, 1].map(side => b.z + side * (b.depth + streetWidth) / 2)))) {
    m.box(x, .084, zz, width + .9, .2, streetWidth * (zz === near || zz === far ? .47 : .85), "#c1b59a");
    for (const side of [-1, 1]) {
      const edge = zz + side * streetWidth * .39;
      if (edge <= near || edge >= far) continue;
      m.box(x, .29, edge, width + .9, .29, .17, "#ebd9b6");
    }
  }
  const boatZ = near + (far - near) * .18;
  m.box(x + 1.1, .084, boatZ, 1.14, .33, 3.94, roman ? "#9b7657" : "#506a71");
  m.box(x + 1.1, .37, boatZ - .16, .98, .57, 2.46, roman ? "#cc9d68" : "#ce8a65");
  m.box(x + 1.1, .93, boatZ - .16, 1.13, .08, 2.57, "#e7d7aa");
}

export function metropolisMesh(city, roman) {
  const mesh = cityMesh();
  const [l, r, b, t] = city.bounds;
  const x = (l + r) / 2, z = (b + t) / 2, width = r - l, depth = t - b;
  mesh.box(x, -1.12, z, width, 1.05, depth, roman ? "#b59573" : "#a69985");
  mesh.box(x, -.07, z, width, .12, depth, roman ? "#baa689" : "#747e81");
  canalMesh(mesh, city, roman);
  const tramAvenue = city.blocks[0].z + (city.blocks[0].depth + city.streetWidth) / 2;
  for (const [i, block] of city.blocks.entries()) {
    const { x, z, width: w, depth: d } = block;
    mesh.box(x, .043, z, w, .23, d, roman ? "#e3c89e" : "#c9c7ad");
    mesh.ground(x, z, w - 1.55, d - 1.55, .277, roman ? "#dfbc91" : "#b7b9a7");
    mesh.ground(x, z, w - .16, 1.15, .281, roman ? "#d0ac85" : "#dad2b6");
    mesh.ground(x, z, 1.2, d - .15, .282, roman ? "#d0ac85" : "#dad2b6");
    for (let lot = 0; lot < 4; lot++) {
      const side = lot < 2 ? 1 : -1;
      if (!block.sites[lot]) plaza(mesh, x + (lot % 2 ? 1 : -1) * w / 4, z + side * d / 4, roman, lot);
      tree(mesh, x + (lot % 2 ? 1 : -1) * (w / 2 - 1.03),
        z + side * (d / 2 - .83), i + lot, roman);
    }
    for (const side of [-1, 1]) {
      const foot = z + side * (d / 2 - .29), xx = x + side * w * .25;
      mesh.box(xx, .28, foot, .13, 2.29, .14, roman ? "#917456" : "#576973");
      mesh.box(xx, 2.44, foot + side * .17, .16, .11, .42, roman ? "#a88963" : "#617683");
      mesh.box(xx, 2.36, foot + side * .32, .26, .092, .21, "#edd69b");
    }
    for (const side of [-1, 1]) {
      const street = z + side * (d / 2 + city.streetWidth / 2);
      if (street <= b || street >= t) continue;
      for (let mark = -2; mark <= 2; mark++) {
        if (roman) {
          mesh.ground(x + mark * 4.5, street, .047, city.streetWidth - .17, .055, "#cdb498");
          mesh.ground(x + mark * 4.5 + 2.1, street + .8, 4.15, .05, .055, "#aa977b");
        } else {
          mesh.ground(x + mark * 4.5, street, 1.5, .081, .064, "#cabd9c");
          mesh.ground(x - w / 2 + 1.1, street + mark * .35, 1.5, .16, .065, "#e1d7bd");
        }
      }
    }
    if (roman) continue;
    const avenue = z + d / 2 + city.streetWidth / 2;
    if (avenue >= t) continue;
    const tram = avenue === tramAvenue;
    if (tram) {
      for (const o of [-.39, .39])
        mesh.ground(x, avenue + 1.1 + o, w + city.streetWidth, .072, .072, "#434f57");
      for (let sleeper = -13; sleeper <= 13; sleeper++)
        mesh.ground(x + sleeper * 1.15, avenue + 1.1, .14, 1.04, .071, "#9b8f81");
      if (i % 2 === 0) vehicle(mesh, x - 4, avenue + 1.1, "#cc6854", true);
    }
    if (!tram) vehicle(mesh, x - 4, avenue + 1.16, "#7fa9a1");
    vehicle(mesh, x + 7, avenue - 1.44, i % 2 ? "#d79562" : "#b7c8c9");
  }
  if (!roman && city.canalX !== null) {
    const bridge = city.canalWidth + .55;
    for (const o of [-.39, .39])
      mesh.ground(city.canalX, tramAvenue + 1.1 + o, bridge, .077, .295, "#434f57");
  }
  // Each shell occupies one contiguous mesh span for the shared cutaway renderer.
  for (const p of city.buildings.values()) metropolisBuilding(mesh, p, roman);
  return mesh;
}
