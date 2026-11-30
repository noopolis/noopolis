// @ts-nocheck
const pair = point => [point[0], point[2]];
const coordinates = point => point.map(n => +n.toFixed(3)).join(",");
export const mapPath = (points, close = false) => points.length
  ? "M" + points.map(coordinates).join("L") + (close ? "Z" : "") : "";

function waterways(city) {
  const water = [...(city.waterPolygons || [])], [,, near, far] = city.bounds;
  const x = city.canalX ?? (city.canal ? city.channelX : undefined);
  if (Number.isFinite(x)) {
    const half = (city.canalWidth ?? city.channelWidth) / 2;
    water.push([[x - half, near], [x + half, near], [x + half, far], [x - half, far]]);
  }
  return water.map(points => mapPath(points, true)).join("");
}

// A skin can lay out more track than the installed services use. Start only
// at visible platforms and follow their connected components, as the scene does.
function installedTrack(city) {
  const track = city.streetPaths?.track, served = new Set();
  for (const station of city.transit?.stations.values() || []) {
    if (station.mode === "bus" || !station.ride) continue;
    const start = track?.nodeAt(station.ride);
    if (!start || served.has(start)) continue;
    const queue = [start];
    served.add(start);
    for (const node of queue) for (const next of node.out.keys()) if (!served.has(next)) {
      served.add(next); queue.push(next);
    }
  }
  if (!served.size) return "";
  return track.edges.filter(edge => served.has(track.nodeAt(edge.from)))
    .map(edge => mapPath([pair(edge.from), pair(edge.to)])).join("");
}

// Reuse the terrain, planting beds, fountains and roof equipment already in
// the scene. Large foundation slabs, vertical facades and raised text are
// covered by their cartographic footprint or label instead.
function mapDetails(city) {
  const garden = new Map(), roofs = new Map(), skip = new Map();
  for (const b of city.buildings?.values() || []) {
    const sign = b.roofSign || b.parkSign;
    if (sign) skip.set(sign.firstFace, sign.faceCount);
  }
  const faces = city.mesh?.faces || [];
  for (let i = 0; i < faces.length; i++) {
    if (skip.has(i)) { i += skip.get(i) - 1; continue; }
    const face = faces[i], points = face.points, building = city.buildings?.get(face.owner);
    if (face.figure || face.pavement || (face.owner && !building && !city.districts?.has(face.owner) &&
      !city.regions?.size)) continue;
    if (face.owner?.startsWith("@station/") || face.owner?.startsWith("@stop/")) continue;
    const roof = building && building.kind !== "park";
    let twiceArea = 0, minY = Infinity, maxY = -Infinity;
    for (let j = 0; j < points.length; j++) {
      const a = points[j], b = points[(j+1)%points.length];
      twiceArea += a[0]*b[2] - b[0]*a[2];
      minY = Math.min(minY,a[1]); maxY = Math.max(maxY,a[1]);
    }
    const size = Math.abs(twiceArea)*.5;
    if (size < .44) continue;
    if (roof) {
      if (minY < building.shell.base + building.shell.height - .01 || size > building.shell.width*building.shell.depth*.71) continue;
    } else if (maxY-minY > .02 || size > 125 || minY < .1) continue;
    const layer = building ? roofs : garden, tone = face.paint.css;
    layer.set(tone, (layer.get(tone) || "") + mapPath(points.map(pair),true));
  }
  return { garden, roofs };
}

export function finderGeometry(city) {
  const streets = city.streetPaths, blocks = city.blocks?.length ? city.blocks :
    (city.xs || []).flatMap(x => city.zs.map(z => ({ x, z, width: city.width, depth: city.depth })));
  const roads = new Map();
  for (const road of streets?.roads || []) {
    const width = road.halfWidth * 2;
    roads.set(width, (roads.get(width) || "") + mapPath(road.points.map(pair)));
  }
  const footprint = ([x, z, w, d]) => mapPath([[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]], true);
  const walkways = streets?.walkways || [];
  const walk = walkways.filter(edge => edge.surface !== "regional-road" && edge.surface !== "crossing")
    .map(edge => mapPath(edge.points.map(pair))).join("");
  const crossings = walkways.filter(edge => edge.surface === "crossing").map(edge => mapPath(edge.points.map(pair))).join("");
  return {
    water: waterways(city), blocks: blocks.map(b => footprint([b.x,b.z,b.width,b.depth])).join(""),
    ...mapDetails(city), roads, walk, crossings, rail: installedTrack(city),
    // Place a regional town first so its neighborhoods can be picked through its footprint.
    areas: Array.from(city.districtFootprints || [], ([id, a]) => ({ id, path: a.loops.map(loop => mapPath(loop, true)).join("") }))
      .sort((a,b) => Number(!!city.regions?.has(b.id)) - Number(!!city.regions?.has(a.id))),
    buildings: Array.from(city.buildings?.values() || []).filter(b => b.shell?.width > 0 && b.shell.depth > 0)
      .map(b => ({ id: b.id, kind: b.kind, path: footprint([b.x,b.z,b.shell.width,b.shell.depth]) })),
  };
}

export function finderProjection(bounds, width, height, zoom = 1, center) {
  if (width < 1 || height < 1) return null;
  const [l, r, n, f] = bounds, pad = Math.min(26, width * .055, height * .115);
  const scale = Math.min((width-2*pad)/Math.max(1,r-l), (height-2*pad)/Math.max(1,f-n)) * zoom;
  const [cx,cz] = center || [(l+r)/2,(n+f)/2];
  const ox = width/2 - cx*scale, oy = height/2 - cz*scale;
  return { scale, ox, oy, point: (x,z) => [ox + x*scale, oy + z*scale],
    world: (x,y) => [(x-ox)/scale, (y-oy)/scale] };
}
