// @ts-nocheck
import { districtBounds, districtParcelGeometry } from "./street-district-loops.ts";

const sourceParcels = new WeakMap();
const paved = new Set(["sidewalk", "footpath", "pavement", "crossing", "bridge", "courtyard"]);

function pavementHeight(city) {
  let height = 0;
  for (const edge of city.streetPaths?.walk?.edges || []) {
    if (paved.has(edge.surface)) height = Math.max(height, edge.from[1], edge.to[1]);
  }
  return height + .01;
}

function streetAxes(city) {
  const axes = [[], []];
  for (const street of city.streetPaths?.roads || []) {
    for (let i = 1; i < street.points.length; i++) {
      const a = street.points[i - 1], b = street.points[i];
      if (Math.abs(a[0] - b[0]) < .00001)
        axes[0].push([a[0], Math.min(a[2], b[2]), Math.max(a[2], b[2])]);
      else if (Math.abs(a[2] - b[2]) < .00001)
        axes[1].push([a[2], Math.min(a[0], b[0]), Math.max(a[0], b[0])]);
    }
  }
  return axes;
}

function parcelBounds(block, city, [avenues, streets]) {
  const width = block.width ?? city.width, depth = block.depth ?? city.depth;
  const halfStreet = (city.streetWidth ?? city.gap ?? 0) / 2;
  function edge(side, offset, across, grid) {
    let result = offset + side * halfStreet, nearest = 2 * halfStreet + .00001;
    for (const [center, start, end] of grid) {
      if (across < start - .00001 || across > end + .00001) continue;
      const margin = side * (center - offset);
      if (margin >= -.00001 && margin < nearest) { result = center; nearest = margin; }
    }
    return result;
  }
  return [
    edge(-1, block.x - width / 2, block.z, avenues),
    edge(1, block.x + width / 2, block.z, avenues),
    edge(-1, block.z - depth / 2, block.x, streets),
    edge(1, block.z + depth / 2, block.x, streets),
  ];
}

function parcelRoof(city, sites, groundY) {
  let top = groundY;
  for (const site of sites) {
    const roof = city.mesh?.owners?.get(site.id)?.max[1] ?? (site.shell && site.shell.base + site.shell.height);
    if (Number.isFinite(roof)) top = Math.max(top, roof);
  }
  return top;
}

// Only occupied, owned grid blocks are admitted. District.bounds is a camera
// convenience that can cover an unrelated district or an entire canal.
export function districtFootprints(city, blocks) {
  if (!blocks && city.districtFootprints) return city.districtFootprints;
  const shapes = new Map(), parcels = new Map(), grid = streetAxes(city);
  const groundY = pavementHeight(city);
  for (const block of blocks || city.blocks || []) {
    const id = block.district?.id ?? block.district, district = city.districts.get(id);
    if (!district || (block.sites && !block.sites.length)) continue;
    const sites = block.sites ?? [...(block.homes || []), ...(block.civic || [])];
    if (!parcels.has(id)) parcels.set(id, { name: district.name, rectangles: [], roofY: groundY });
    const group = parcels.get(id);
    group.rectangles.push(parcelBounds(block, city, grid));
    group.roofY = Math.max(group.roofY, parcelRoof(city, sites, groundY));
  }
  for (const [id, { name, rectangles, roofY }] of parcels) {
    const shape = districtParcelGeometry(rectangles);
    if (shape) shapes.set(id, { id, name, ...shape, groundY, roofY });
  }
  sourceParcels.set(shapes, parcels);
  return shapes;
}

function placed(shape, move) {
  const xz = ([x, z]) => {
    const at = move([x, shape.groundY, z]);
    return [at[0], at[2]];
  };
  const loops = shape.loops.map(loop => loop.map(xz));
  const [l, r, n, f] = shape.labelBounds, [x, z] = shape.anchor;
  return { ...shape, loops, anchor: xz(shape.anchor), bounds: districtBounds(loops),
    labelBounds: districtBounds([[[l, n], [r, n], [r, f], [l, f]].map(xz)]),
    groundY: move([x, shape.groundY, z])[1], roofY: move([x, shape.roofY, z])[1] };
}

export function placeDistrictFootprints(world, city, marker, move) {
  const local = city.districtFootprints;
  if (!local?.size) return;
  const shapes = world.districtFootprints ??= new Map();
  for (const [id, shape] of local) shapes.set(id, placed(shape, move));
  if (local.size === 1 && local.has(marker.id)) return;
  // A composed town can own several named districts. Union its actual
  // parcels, leaving the coast, canals and adjacent settlements visible.
  const groups = [...sourceParcels.get(local).values()];
  const town = districtParcelGeometry(groups.flatMap(group => group.rectangles));
  shapes.set(marker.id, placed({ ...town, id: marker.id, name: marker.name,
    groundY: local.values().next().value.groundY, roofY: Math.max(...groups.map(group => group.roofY)) }, move));
}
