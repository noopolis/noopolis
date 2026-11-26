const stone = "#f4ddaa", mortar = "#c19b6d", tile = "#a85036";
const ground = 1.18;
const shore = z => -27 + 7 * Math.sin(z / 19) + 3.3 * Math.cos(z / 8);

function polygon(mesh, points, y, color) {
  mesh.face(points.map(([x, z]) => [x, y, z]), color);
}

function road(mesh, points, width, y, color) {
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1], [nextX, nextZ] = points[i], dx = nextX - x, dz = nextZ - z;
    const length = Math.hypot(dx, dz);
    if (!length) continue;
    const u = dz * width / length / 2, v = -dx * width / length / 2;
    polygon(mesh, [[x + u, z + v], [nextX + u, nextZ + v], [nextX - u, nextZ - v], [x - u, z - v]], y, color);
    mesh.oval(nextX, y, nextZ, width / 2, width / 2, color, 7);
  }
}

function hills(mesh, x, z, radius, height) {
  const outer = [[-1, -.6], [-.2, -1], [.7, -.83], [1, .22], [.45, 1], [-.8, .77]];
  const ring = outer.map(([a, b]) => [x + a * radius, ground, z + b * radius * .78]);
  const crest = [x + radius * .1, ground + height, z - radius * .13];
  ring.forEach((point, i) => mesh.face([point, ring[(i + 1) % ring.length], crest],
    ["#b5b081", "#cebd91", "#dad0a0", "#b9b18b", "#a3a17c", "#a3a27e"][i]));
}

function cypress(mesh, x, z, scale) {
  mesh.box(x, ground, z, .22 * scale, .9 * scale, .22 * scale, "#795b3d");
  mesh.crown(x, ground + .45 * scale, z, .72 * scale, 3.7 * scale, "#4f6746");
}

function farmhouse(mesh, x, z, w = 3.3, d = 3.1, h = 1.75) {
  mesh.box(x, ground, z, w, h, d, stone);
  mesh.roof(x, ground + h, z, w + .32, .98, d + .28, tile, stone);
  mesh.box(x + w * .16, ground, z + d / 2 + .025, .59, 1.04, .065, "#6c4c38");
}

function temple(mesh, x, z, scale) {
  const at = (w, a, d, color, dx = 0, dz = 0, y = 0) =>
    mesh.box(x + dx * scale, ground + y * scale, z + dz * scale, w * scale, a * scale, d * scale, color);
  at(7.8, .35, 5.05, mortar);
  at(7.2, .36, 4.6, stone, 0, 0, .35);
  at(6.1, 2.12, 2.05, stone, 0, -.7, .71);
  for (const dx of [-2.7, -.9, .9, 2.7]) {
    at(.63, .2, .66, stone, dx, 1.57, .71);
    at(.4, 1.84, .4, "#ffedc3", dx, 1.57, .89);
    at(.65, .23, .65, stone, dx, 1.57, 2.65);
  }
  at(7, .36, 4.3, mortar, 0, 0, 2.82);
  mesh.roof(x, ground + 3.18 * scale, z, 7.1 * scale, 1.16 * scale, 4.45 * scale, tile, stone);
}

function amphitheater(mesh, x, z) {
  const ring = (rx, rz, y, i) => {
    const angle = i * Math.PI / 9;
    return [x + rx * Math.cos(angle), ground + y, z + rz * Math.sin(angle)];
  };
  mesh.oval(x, ground + .03, z, 4.6, 3.85, "#c6a779", 18);
  for (let i = 0; i < 18; i++) {
    mesh.face([ring(4.6, 3.85, 0, i), ring(4.6, 3.85, 0, i + 1),
      ring(4.6, 3.85, 2.65, i + 1), ring(4.6, 3.85, 2.65, i)], stone, i % 2 ? .88 : .99);
    mesh.face([ring(4.6, 3.85, 2.65, i), ring(4.6, 3.85, 2.65, i + 1),
      ring(2.9, 2.1, .5, i + 1), ring(2.9, 2.1, .5, i)], mortar);
    const arch = [ring(4.64, 3.89, .17, i + .22), ring(4.64, 3.89, .17, i + .78),
      ring(4.64, 3.89, 1.28, i + .78), ring(4.64, 3.89, 1.64, i + .5), ring(4.64, 3.89, 1.28, i + .22)];
    mesh.face(arch, "#79583e");
  }
}

function galley(mesh, x, z) {
  polygon(mesh, [[x - 2.8, z], [x - 1.7, z - .64], [x + 1.9, z - .64],
    [x + 3.1, z], [x + 1.75, z + .64], [x - 2, z + .64]], .33, "#815540");
  mesh.box(x, .34, z, .14, 3.65, .13, "#6e4d37");
  mesh.face([[x - 1.58, 2.28, z], [x + 1.65, 2.28, z],
    [x + 1.36, 3.62, z], [x - 1.13, 3.62, z]], "#f1dab0");
  for (const side of [-1, 1]) for (let i = -1; i <= 1; i++)
    road(mesh, [[x + i, z], [x + i - .72, z + side * 1.38]], .10, .42, "#ca9e6e");
}

export function romanTerrain(mesh, bounds, provinces) {
  const [left, right, north, south] = bounds;
  mesh.box((left + right) / 2, -2.7, (north + south) / 2, right - left, 2.7, south - north, "#446970");
  const stripes = Math.ceil((south - north) / 5);
  let region = 0;
  for (let i = 0; i < stripes; i++) {
    const z0 = north + (south - north) * i / stripes, z1 = north + (south - north) * (i + 1) / stripes;
    const x0 = shore(z0), x1 = shore(z1);
    while (region < provinces.length - 1 && z0 >= provinces[region].to) region++;
    const bay = [[left, z0], [x0 - 1.8, z0], [x1 - 1.8, z1], [left, z1]];
    polygon(mesh, bay, .02, ["#527d81", "#557f81", "#547c80"][i % 3]);
    polygon(mesh, [[x0 - 2.05, z0], [x0, z0], [x1, z1], [x1 - 2.05, z1]], .055, "#78a49c");
    polygon(mesh, [[x0, z0], [right, z0], [right, z1], [x1, z1]], ground, region % 2 ? "#c7bc8e" : "#d4c394");
    const coast = [[x0, 0, z0], [x1, 0, z1], [x1, ground, z1], [x0, ground, z0]];
    mesh.face(coast, "#ad9879");
    mesh.face([[right, -2.7, z0], [right, -2.7, z1], [right, ground, z1], [right, ground, z0]], "#aa936d");
    if (i % 3 !== 1) {
      const x = left + 6 + (i * 11) % 21;
      road(mesh, [[x, z0 + 1], [x + 4 + i % 4, z0 + 1]], .20, .045, "#87a8a3");
    }
  }
  for (const z of [north, south])
    mesh.face([[shore(z), 0, z], [right, 0, z], [right, ground, z], [shore(z), ground, z]], "#b49e74");

  for (const [i, province] of provinces.entries()) {
    const { x, z, from, to } = province;
    const rim = [[shore(from) + 2, from], [4, from + 2.5], [28, from - 1.1], [right, from + 1.8]];
    if (i) {
      road(mesh, rim, .6, ground + .009, "#aa8d67");
      road(mesh, rim, .17, ground + .018, "#e9d5a9");
    }
    hills(mesh, right - 11, from + 13.5, 11.2, 5.9);
    hills(mesh, right - 19, from + 10.3, 7.4, 4.4);
    hills(mesh, right - 12, to - 12, 11.7, i % 2 ? 9.1 : 6.3);
    hills(mesh, right - 23, to - 10, 7.5, 4.1);
    for (let field = 0; field < 5; field++) {
      const fx = x - 11 + field * 2.5, fz = z + 7.8;
      if (to - fz < 4) break;
      polygon(mesh, [[fx, fz], [fx + 2.25, fz - .42], [fx + 2.85, fz + 4.2], [fx + .34, fz + 4.8]],
        ground + .02, field % 2 ? "#b2ad7a" : "#c3b684");
    }
    for (let i = 0; i < 5; i++) cypress(mesh, right - 30 - i * 1.28, from + 13 + Math.sin(i) * 1.5, .53 + i * .1);
    const edge = shore(to - 11);
    hills(mesh, edge + 13, to - 9, 6.5, 2.4);
    hills(mesh, edge + 18, to - 7, 4.3, 1.7);
    for (let n = 0; n < 5; n++) cypress(mesh, edge + 9 + n * 1.22, to - 14 + Math.cos(n) * 1.3, .51 + n * .07);
    if (i % 2 === 0) {
      const end = from + 7;
      const river = [[shore(end), end], [-9, end + 1], [-2, end - 2], [9, end - 1], [18, end - 4], [31, end - 3]];
      road(mesh, river, 1.36, ground + .006, "#a8a681");
      road(mesh, river, .75, ground + .013, "#8da39a");
    }
  }
}

export function romanRoads(mesh, provinces) {
  const route = points => {
    road(mesh, points, 1.55, ground + .035, "#a98d66");
    road(mesh, points, .87, ground + .04, "#efe0b4");
  };
  for (const province of provinces) {
    const { x, z, settlements } = province;
    for (const node of settlements) {
      const bend = (node.x + x) / 2;
      route([[x, z], [bend, z], [bend - 3, node.z], [node.x, node.z]]);
    }
  }
  if (provinces.length > 1) route(provinces.map(({ x, z }) => [x, z]));
}

export function romanSettlement(mesh, node) {
  const { x, z, type } = node;
  mesh.tag(node.id);
  if (type === "province") {
    mesh.ground(x, z, 5.5, 4, ground + .06, "#b89f73");
    mesh.box(x, ground, z, 2.4, .62, 1.95, mortar);
    mesh.box(x, ground + .62, z, 1.28, 2.5, 1.23, stone);
    mesh.box(x, ground + 3.12, z, 1.62, .23, 1.52, mortar);
  } else {
    const capital = type === "capital", port = type === "port";
    mesh.ground(x, z, capital ? 19 : 11, capital ? 12 : 9, ground + .06, "#b89f73");
    mesh.ground(x, z, capital ? 18.2 : 10.3, capital ? 11.2 : 8.3, ground + .065, "#dec695");
    farmhouse(mesh, x - 3.8, z + 2.5);
    farmhouse(mesh, x + 3.7, z + 2.4);
    if (capital) {
      temple(mesh, x - 4.05, z - 2.05, 1.04);
      amphitheater(mesh, x + 4.2, z - 1.52);
      farmhouse(mesh, x - 7.15, z + 2.65, 2.4, 3);
      cypress(mesh, x - 8.7, z - 3.7, .83);
    } else if (port) {
      const coast = shore(z);
      mesh.box((x + coast - 5) / 2, .05, z + .2, x - coast + 5, 1.33, 2, "#ae8a62");
      mesh.box(coast - 4.5, .05, z - 2.3, 1.5, 1.33, 6.8, "#c49c6c");
      farmhouse(mesh, x + 1, z - 2.2, 5.4, 3.45, 2.2);
      galley(mesh, coast - 8.2, z + 3.7);
      galley(mesh, coast - 12.7, z - 3.05);
    } else temple(mesh, x, z - 1.72, .73);
  }
  mesh.tag(null);
}

export const romanCoast = shore;
