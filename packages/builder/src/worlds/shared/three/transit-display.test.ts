import { readdirSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { eyeCamera, MODEL_PER_METRE } from "../layout/index.ts";
import { readGlbSliced } from "./body-glb.ts";
import { measureSign } from "./city-sign-type.ts";
import { trafficInstances } from "./traffic-models.ts";
import { shortTransitSign, transitDestination } from "./transit-display.ts";
import { loadVehicleFile, vehicleAsset } from "./vehicle-assets.ts";
import { vehicleFrame } from "./vehicle-frame.ts";
import { PLATE_PAINT } from "./vehicle-plates.ts";

const CITIES_DIR = resolve(import.meta.dirname, "../../../../../registry/cities");
const SOCIETIES_DIR = resolve(import.meta.dirname, "../../../../../registry/societies");
const VEHICLES_DIR = resolve(import.meta.dirname, "./vehicles");

const TRANSIT_MODELS = [
  "nyc-bus", "bus", "colectivo", "double-decker-bus", "at-bus", "at-minibus", "ratp-bus",
  "gvb-15g", "bvg-flexity", "sirio-tram",
] as const;

const FOREIGN_TOKENS: Readonly<Record<string, readonly string[]>> = {
  amsterdam: ["CENTRAAL", "LEIDSEPLEIN", "MARNIXPLEIN", "OOSTENBURG", "ELANDSGRACHT", "MAURITSKADE"],
  berlin: ["ALEX", "KUPFERGRABEN", "KRUMME LANKE", "MEXIKOPLATZ", "NORDBAHNHOF", "FRIEDRICHSTR", "MOABIT"],
  paris: ["PARIS", "GARE DE LYON", "CHAMP DE MARS", "BIR HAKEIM", "OBERKAMPF", "DUPLEIX", "CONCORDE"],
  florence: ["LEONARDO", "VESPUCCI", "SAN FREDIANO", "PORTA PRATO", "BECCARIA", "BOBOLI"],
  "buenos-aires": ["FLORES", "BELGRANO", "RIVADAVIA", "CORRIENTES", "YRIGOYEN", "SARMIENTO", "BILLINGHURST"],
  "new-york": ["CROSSTOWN", "SOUTH FERRY", "10TH AVE", "1ST AVE"],
};

const cityGroup = (city: string): string =>
  city.startsWith("amsterdam") ? "amsterdam"
    : city.startsWith("berlin") ? "berlin"
      : city.startsWith("buenos-aires") ? "buenos-aires"
        : city;

function glbModelFor(cityBusForm: string | undefined, lineModel: string | undefined): string {
  if (lineModel === "bus" && cityBusForm === "colectivo") return "colectivo";
  if (lineModel === "tram") return "gvb-15g";
  if (lineModel === "yellow-tram") return "bvg-flexity";
  return lineModel ?? "bus";
}

afterEach(() => pinQuality(null));

describe("city transit destination signs and liveries", () => {
  it("never shows another city's sign on any bus or tram line in any city", () => {
    const cities = readdirSync(CITIES_DIR).sort();
    let checkedLines = 0;
    for (const city of cities) {
      const cityPath = resolve(CITIES_DIR, city, "city.json");
      const transitPath = resolve(CITIES_DIR, city, "transit.json");
      if (!existsSync(cityPath)) continue;
      const cityDef = JSON.parse(readFileSync(cityPath, "utf8")) as {
        transport?: { bus?: boolean };
        traffic?: { vehicles?: { bus?: { form?: string; palette?: string[] } } };
      };
      const group = cityGroup(city);
      if (city === "amsterdam" || city === "amsterdam-ndsm") {
        expect(cityDef.traffic?.vehicles?.bus?.palette?.[0], city).toBe("#eef0ee");
      }
      if (city === "buenos-aires" || city === "buenos-aires-almagro") {
        expect(cityDef.traffic?.vehicles?.bus?.form, city).toBe("colectivo");
      }
      if (!existsSync(transitPath)) continue;
      const transit = JSON.parse(readFileSync(transitPath, "utf8")) as {
        lines: { id: string; ref: string; mode: string; vehicleModel?: string }[];
      };
      for (const line of transit.lines) {
        if (line.mode !== "bus" && line.mode !== "tram") continue;
        checkedLines++;
        const model = glbModelFor(cityDef.traffic?.vehicles?.bus?.form, line.vehicleModel);
        if (city === "new-york") expect(line.vehicleModel, line.id).toBe("nyc-bus");
        const service = `line-${line.id}`;
        const fwd = transitDestination(model, { service, heading: 0, nextStop: "stop-a" });
        const rev = transitDestination(model, { service, heading: Math.PI, nextStop: "stop-a-r" });
        expect(fwd, `${city}/${line.id} fwd`).toBeTruthy();
        expect(rev, `${city}/${line.id} rev`).toBeTruthy();
        const refToken = line.ref.replace(/([A-Z]\d+|\d+).*/, "$1").toUpperCase();
        for (const sign of [fwd!, rev!]) {
          expect(measureSign(sign), `${city}/${line.id}: ${sign}`).toBeGreaterThan(0);
          expect(shortTransitSign(sign), `${city}/${line.id}`).toBe(refToken);
          for (const [otherGroup, tokens] of Object.entries(FOREIGN_TOKENS)) {
            if (otherGroup === group) continue;
            for (const token of tokens) {
              expect(sign, `${city}/${line.id} must not show ${otherGroup} sign "${token}"`).not.toContain(token);
            }
          }
        }
      }
    }
    expect(checkedLines).toBeGreaterThanOrEqual(40);
    for (const slug of readdirSync(SOCIETIES_DIR).sort()) {
      const projPath = resolve(SOCIETIES_DIR, slug, "project.json");
      if (!existsSync(projPath)) continue;
      const doc = JSON.parse(readFileSync(projPath, "utf8")) as {
        society?: { worldLayout?: string; liveSession?: { publicTransport?: { lines?: { id: string; mode: string; vehicleModel?: string }[] } } };
      };
      if (doc.society?.worldLayout !== "new-york") continue;
      for (const line of doc.society.liveSession?.publicTransport?.lines ?? []) {
        if (line.mode === "bus") expect(line.vehicleModel, `${slug}/${line.id}`).toBe("nyc-bus");
      }
    }
  });

  it("replaces baked static sign tiles with dynamic displays on every bus and street tram GLB", async () => {
    for (const name of TRANSIT_MODELS) {
      const bytes = readFileSync(resolve(VEHICLES_DIR, `${name}-near.glb`));
      const glb = await readGlbSliced(bytes);
      const displays = (glb.extras as { displays?: { at: number[]; right: number[]; short?: boolean }[] }).displays ?? [];
      expect(displays.length, `${name} displays`).toBeGreaterThanOrEqual(name === "colectivo" ? 1 : 2);
      const cab = glb.meshes.get("cab")!;
      for (const label of cab.parts) {
        const [, tile = "0"] = label.split("|");
        expect(Number(tile), `${name} static sign tile ${label}`).toBeLessThan(8);
      }
    }
  });

  it("gives the New York bus two right doors, blank plates, no fleet number tile, and live M42/M15 signs", async () => {
    pinQuality("high");
    await loadVehicleFile("nyc-bus-near");
    const bytes = readFileSync(resolve(VEHICLES_DIR, "nyc-bus-near.glb"));
    const glb = await readGlbSliced(bytes);
    const extras = glb.extras as {
      floor?: number;
      doorWidth?: number;
      doors?: number[];
      seats?: { cab?: number[][] };
      wheels?: { cab?: number[][] };
      displays?: { at: number[]; right: number[]; short?: boolean }[];
    };
    expect(extras.doors).toHaveLength(2);
    expect(extras.displays).toHaveLength(3);
    expect(extras.displays!.some((d) => d.at[0]! > 5.5)).toBe(true);
    expect(extras.displays!.some((d) => d.at[2]! > 1.2)).toBe(true);
    expect(extras.displays!.some((d) => d.at[0]! < -5.8 && d.short === true)).toBe(true);

    const floorY = extras.floor!;
    const doorHalf = extras.doorWidth! / 2;
    const axles = [...new Set((extras.wheels?.cab ?? []).map((w) => w[0]!))];
    const seats = extras.seats?.cab ?? [];
    expect(seats.length).toBeGreaterThanOrEqual(14);
    for (const [sx, sy, sz] of seats) {
      expect(sy! - floorY, `seat at ${sx} height above floor`).toBeLessThanOrEqual(.95);
      if (sz! > 0) {
        for (const door of extras.doors!) {
          const behindDoor = sx! + .55 <= door - doorHalf;
          const aheadOfDoor = sx! - .22 >= door + doorHalf;
          expect(behindDoor || aheadOfDoor, `kerb seat ${sx} clear of open door ${door}`).toBe(true);
        }
      }
      if (sy! > floorY + .6) {
        expect(axles.some((a) => Math.abs(sx! - a) < .56), `raised seat ${sx} rests on wheel box`).toBe(true);
      }
    }

    const cab = glb.meshes.get("cab")!;
    expect(cab.parts.some((p) => p.endsWith("|6"))).toBe(false);
    expect(cab.parts.some((p) => p.startsWith(PLATE_PAINT + "|"))).toBe(true);

    const camera = eyeCamera([0, 2, 10], 0, .1, 45, 1280, 720);
    const draw = (service: string) => vehicleFrame(trafficInstances([{
      id: service + "/1", mode: "bus", at: [0, 0, 0], heading: .5,
      vehicleModel: "nyc-bus", service, scale: 1 / MODEL_PER_METRE,
    }]), camera, undefined, { color: "#e9e8e2" })![0]!.mesh;

    const m42 = draw("line-bus-m42");
    const m15 = draw("line-bus-m15");
    expect(m42).not.toBe(m15);
    const amber = (verts: number[]) => {
      const pts: { x: number; y: number; z: number }[] = [];
      for (let i = 0; i < verts.length; i += 6) {
        if (verts[i + 5]! < -2.5 && verts[i + 3]! > 1.4) pts.push({ x: verts[i]!, y: verts[i + 1]!, z: verts[i + 2]! });
      }
      return pts;
    };
    const m42Pts = amber(m42.vertices);
    expect(m42Pts.some((p) => p.x > 5.5 * MODEL_PER_METRE)).toBe(true);
    expect(m42Pts.some((p) => p.z > 1.2 * MODEL_PER_METRE)).toBe(true);
    expect(m42Pts.some((p) => p.x < -5.8 * MODEL_PER_METRE)).toBe(true);
    expect(m42Pts.length).not.toBe(amber(m15.vertices).length);

    // Default bare asset without fleet service still loads cleanly.
    const bare = vehicleAsset({ name: "nyc-bus", section: "cab", unit: 1 }, true)!;
    expect(bare.body.vertices.length).toBeGreaterThan(1000);
  });
});
