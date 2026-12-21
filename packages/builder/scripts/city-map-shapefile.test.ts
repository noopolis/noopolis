import { expect, test } from "vitest";
import { csvRows, readPolygons } from "./city-map-shapefile.ts";

// A shapefile of polygon records and its dBASE table, written the way GIS tools write them.
function shapefile(records: { rings: [number, number][][]; height: string }[]): { shp: Uint8Array; dbf: Uint8Array } {
  const bodies = records.map(({ rings }) => {
    const points = rings.flatMap((ring) => [...ring, ring[0]!]);
    const view = new DataView(new ArrayBuffer(44 + rings.length * 4 + points.length * 16));
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    view.setInt32(0, 5, true);
    [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) => view.setFloat64(4 + i * 8, v, true));
    view.setInt32(36, rings.length, true);
    view.setInt32(40, points.length, true);
    let start = 0;
    rings.forEach((ring, i) => { view.setInt32(44 + i * 4, start, true); start += ring.length + 1; });
    points.forEach(([x, y], i) => { view.setFloat64(44 + rings.length * 4 + i * 16, x, true); view.setFloat64(52 + rings.length * 4 + i * 16, y, true); });
    return new Uint8Array(view.buffer);
  });
  const shp = new Uint8Array(100 + bodies.reduce((n, b) => n + 8 + b.length, 0)), shpView = new DataView(shp.buffer);
  let at = 100;
  bodies.forEach((body, i) => { shpView.setInt32(at, i + 1); shpView.setInt32(at + 4, body.length / 2); shp.set(body, at + 8); at += 8 + body.length; });
  const fieldLength = 8, headerLength = 32 + 32 + 1, rowLength = 1 + fieldLength;
  const dbf = new Uint8Array(headerLength + records.length * rowLength + 1), dbfView = new DataView(dbf.buffer);
  dbfView.setUint32(4, records.length, true);
  dbfView.setUint16(8, headerLength, true);
  dbfView.setUint16(10, rowLength, true);
  dbf.set(new TextEncoder().encode("altura"), 32);
  dbf[32 + 11] = "N".charCodeAt(0);
  dbf[32 + 16] = fieldLength;
  dbf[64] = 0x0d;
  records.forEach((r, i) => dbf.set(new TextEncoder().encode(" " + r.height.padStart(fieldLength)), headerLength + i * rowLength));
  return { shp, dbf };
}

test("readPolygons reads each record's rings and attributes, and skips records outside the box", () => {
  const { shp, dbf } = shapefile([
    { rings: [[[0, 0], [0, 1], [1, 1], [1, 0]]], height: "8.4" },
    { rings: [[[5, 5], [5, 6], [6, 6], [6, 5]], [[5.2, 5.2], [5.8, 5.2], [5.8, 5.8], [5.2, 5.8]]], height: "22.4" },
  ]);
  const all = readPolygons(shp, dbf);
  expect(all.map((r) => [r.rings.length, r.rings[0]!.length, r.fields["altura"]])).toEqual([[1, 4, "8.4"], [2, 4, "22.4"]]);
  expect(readPolygons(shp, dbf, [4, 4, 7, 7]).map((r) => r.fields["altura"])).toEqual(["22.4"]);
});

test("csvRows reads quoted fields with commas and quotes", () => {
  expect([...csvRows('long,lat,name\n-58.4,-34.6,"Plátano, ""London"""\n-58.5,-34.7,\n')]).toEqual([
    { long: "-58.4", lat: "-34.6", name: 'Plátano, "London"' },
    { long: "-58.5", lat: "-34.7", name: "" },
  ]);
});
