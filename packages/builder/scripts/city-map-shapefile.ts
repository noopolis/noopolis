// Reads the polygons of an ESRI shapefile (.shp with its .dbf attributes) and the rows of a CSV, for the open data a
// city imports beside OpenStreetMap (city-map-import.ts). Only what those imports need: polygon records in
// longitude, latitude order, string attributes and quoted CSV fields.

/** One polygon record: its rings (each [lon, lat] points, first point not repeated) and its attributes. */
export interface ShapeRecord { rings: [number, number][][]; fields: Record<string, string> }

/** The polygon records of `shp` whose box meets `box` ([west, south, east, north]), with their `dbf` attributes. */
export function readPolygons(shp: Uint8Array, dbf: Uint8Array, box?: readonly [number, number, number, number]): ShapeRecord[] {
  const s = new DataView(shp.buffer, shp.byteOffset, shp.byteLength), d = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength);
  const headerLength = d.getUint16(8, true), rowLength = d.getUint16(10, true);
  const latin1 = new TextDecoder("latin1"), utf8 = new TextDecoder("utf-8");
  const fields: { name: string; at: number; length: number }[] = [];
  for (let o = 32, at = 1; dbf[o] !== 0x0d; o += 32) {
    const length = dbf[o + 16]!;
    fields.push({ name: latin1.decode(dbf.subarray(o, o + 11)).replace(/\0.*$/s, ""), at, length });
    at += length;
  }
  const records: ShapeRecord[] = [];
  for (let offset = 100, row = 0; offset + 8 <= shp.byteLength; row++) {
    const length = s.getInt32(offset + 4) * 2, c = offset + 8;
    offset = c + length;
    if (s.getInt32(c, true) !== 5) continue;
    const west = s.getFloat64(c + 4, true), south = s.getFloat64(c + 12, true), east = s.getFloat64(c + 20, true), north = s.getFloat64(c + 28, true);
    if (box && (east < box[0] || west > box[2] || north < box[1] || south > box[3])) continue;
    const parts = s.getInt32(c + 36, true), points = s.getInt32(c + 40, true), at = c + 44 + parts * 4;
    const rings: [number, number][][] = [];
    for (let p = 0; p < parts; p++) {
      const from = s.getInt32(c + 44 + p * 4, true), to = p + 1 < parts ? s.getInt32(c + 48 + p * 4, true) : points;
      const ring: [number, number][] = [];
      for (let i = from; i < to; i++) ring.push([s.getFloat64(at + i * 16, true), s.getFloat64(at + i * 16 + 8, true)]);
      const [first, last] = [ring[0], ring.at(-1)];
      if (ring.length > 1 && first![0] === last![0] && first![1] === last![1]) ring.pop();
      if (ring.length > 2) rings.push(ring);
    }
    const start = headerLength + row * rowLength, values: Record<string, string> = {};
    for (const f of fields) {
      const bytes = dbf.subarray(start + f.at, start + f.at + f.length);
      values[f.name] = (isUtf8(bytes) ? utf8 : latin1).decode(bytes).trim();
    }
    if (rings.length) records.push({ rings, fields: values });
  }
  return records;
}

function isUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** The rows of a CSV with a header line, by column name. Fields may be quoted, with "" for a quote. */
export function* csvRows(text: string): Generator<Record<string, string>, void, void> {
  let header: string[] | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const cells: string[] = [];
    for (let i = 0; i <= line.length;) {
      if (line[i] === '"') {
        let value = "", j = i + 1;
        for (; j < line.length; j++) {
          if (line[j] === '"' && line[j + 1] === '"') { value += '"'; j++; } else if (line[j] === '"') break; else value += line[j];
        }
        cells.push(value);
        i = j + 2;
      } else {
        const end = line.indexOf(",", i), stop = end < 0 ? line.length : end;
        cells.push(line.slice(i, stop));
        i = stop + 1;
      }
    }
    if (!header) header = cells;
    else yield Object.fromEntries(header.map((name, k) => [name, cells[k] ?? ""]));
  }
}
