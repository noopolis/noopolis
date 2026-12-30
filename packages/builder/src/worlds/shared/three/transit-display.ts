// Live destination signs for every city bus and street tram, keyed by fleet model, service id and direction.
// Each city maps only its own lines so no vehicle can show a sign from another city.
import { br481Destination, nsSngDestination } from "./br481-display.ts";
import type { TrafficPose } from "./traffic-models.ts";

interface LineSign {
  readonly fwd: string;
  readonly rev: string;
  readonly dir: readonly [number, number];
}

const ROUTES_BY_MODEL: Readonly<Record<string, Readonly<Record<string, LineSign>>>> = {
  "nyc-bus": {
    "line-bus-m42": { fwd: "M42 CROSSTOWN", rev: "M42 10TH AVE", dir: [.86, .51] },
    "line-bus-m15": { fwd: "M15 SOUTH FERRY", rev: "M15 1ST AVE", dir: [-.48, .87] },
    "line-bus-m5": { fwd: "M5 5TH AVE", rev: "M5 6TH AVE", dir: [-.48, .87] },
    "line-bus-m7": { fwd: "M7 6TH AVE", rev: "M7 7TH AVE", dir: [-.48, .87] },
    "line-bus-m104": { fwd: "M104 42ND ST", rev: "M104 BROADWAY", dir: [.86, .51] },
  },
  bus: {
    "line-bus-18": { fwd: "18 MARNIXPLEIN", rev: "18 CENTRAAL", dir: [-1, .07] },
    "line-bus-22": { fwd: "22 HAARLEMMERPL", rev: "22 CENTRAAL", dir: [-.89, -.45] },
    "line-bus-42": { fwd: "42 OOSTENBURG", rev: "42 CENTRAAL", dir: [.77, .64] },
    "line-bus-35": { fwd: "35 NOORD", rev: "35 NDSM", dir: [.7, -.7] },
    "line-bus-36": { fwd: "36 NOORD", rev: "36 NDSM", dir: [.7, -.7] },
    "line-bus-391": { fwd: "391 CENTRAAL", rev: "391 NDSM", dir: [0, 1] },
  },
  "gvb-15g": {
    "line-tram-2": { fwd: "2 LEIDSEPLEIN", rev: "2 CENTRAAL", dir: [-.59, .8] },
    "line-tram-4": { fwd: "4 FREDERIKSPL", rev: "4 CENTRAAL", dir: [-.05, 1] },
    "line-tram-5": { fwd: "5 NASSAUKADE", rev: "5 LEIDSEPLEIN", dir: [-.06, -1] },
    "line-tram-12": { fwd: "12 HAARLEMMERPL", rev: "12 MARNIXPLEIN", dir: [.38, -.92] },
    "line-tram-14": { fwd: "14 CENTRAAL", rev: "14 MAURITSKADE", dir: [-.64, -.77] },
    "line-tram-17": { fwd: "17 LEIDSEPLEIN", rev: "17 CENTRAAL", dir: [-.59, .81] },
    "line-tram-19": { fwd: "19 ELANDSGRACHT", rev: "19 MAURITSKADE", dir: [-.98, -.2] },
  },
  "double-decker-bus": {
    "line-bus-100": { fwd: "100 ZOO", rev: "100 ALEX", dir: [-.98, .18] },
    "line-bus-120": { fwd: "120 WEDDING", rev: "120 HBF", dir: [.05, -1] },
    "line-bus-123": { fwd: "123 MOABIT", rev: "123 HBF", dir: [-.67, -.74] },
    "line-bus-147": { fwd: "147 HBF", rev: "147 MITTE", dir: [-.76, -.65] },
    "line-bus-200": { fwd: "200 ZOO", rev: "200 ALEX", dir: [-.91, .41] },
    "line-bus-245": { fwd: "245 MOABIT", rev: "245 FRIEDRICHSTR", dir: [-.96, -.26] },
    "line-bus-118": { fwd: "118 POTSDAMER CH", rev: "118 KRUMME LANKE", dir: [-.48, .88] },
    "line-bus-622": { fwd: "622 KRUMME LANKE", rev: "622 MEXIKOPLATZ", dir: [.49, -.87] },
  },
  "bvg-flexity": {
    "line-m1": { fwd: "M1 ZIONSKIRCHPL", rev: "M1 KUPFERGRABEN", dir: [.38, -.92] },
    "line-m4": { fwd: "M4 HACKESCHER", rev: "M4 ALEX", dir: [-.96, .27] },
    "line-m5": { fwd: "M5 HBF", rev: "M5 ALEX", dir: [-1, .05] },
    "line-m8": { fwd: "M8 HBF", rev: "M8 ALEX", dir: [-1, .05] },
    "line-m10": { fwd: "M10 NORDBAHNHOF", rev: "M10 MOABIT", dir: [.89, -.46] },
  },
  "ratp-bus": {
    "line-bus-38": { fwd: "38 REAUMUR", rev: "38 LES ECOLES", dir: [.38, -.92] },
    "line-bus-42": { fwd: "42 DUPLEIX", rev: "42 CONCORDE", dir: [-.79, .61] },
    "line-bus-63": { fwd: "63 GARE DE LYON", rev: "63 SABLONS", dir: [.95, .31] },
    "line-bus-69": { fwd: "69 CHAMP DE MARS", rev: "69 POPINCOURT", dir: [-1, .08] },
    "line-bus-72": { fwd: "72 BIR HAKEIM", rev: "72 GARE DE LYON", dir: [-.98, -.21] },
    "line-bus-96": { fwd: "96 OBERKAMPF", rev: "96 RENNES", dir: [.88, -.47] },
  },
  "at-bus": {
    "line-bus-6": { fwd: "6 GRAMSCI", rev: "6 SAN FREDIANO", dir: [1, -.08] },
    "line-bus-11": { fwd: "11 STROZZI", rev: "11 BOBOLI", dir: [.3, -.95] },
    "line-bus-14": { fwd: "14 STAZIONE", rev: "14 ABRUZZI", dir: [-.89, -.46] },
    "line-bus-23": { fwd: "23 PORTA PRATO", rev: "23 SERRISTORI", dir: [-.77, -.64] },
  },
  "at-minibus": {
    "line-bus-c1": { fwd: "C1 SERRAGLI", rev: "C1 CAVOUR", dir: [-.62, .78] },
    "line-bus-c2": { fwd: "C2 SOLFERINO", rev: "C2 BECCARIA", dir: [-.98, -.21] },
    "line-bus-c3": { fwd: "C3 BECCARIA", rev: "C3 IL PRATO", dir: [.97, .24] },
    "line-bus-c4": { fwd: "C4 POGGI", rev: "C4 S M MAGGIORE", dir: [.68, .73] },
  },
  "sirio-tram": {
    "line-t1": { fwd: "T1 LEONARDO", rev: "T1 FORTEZZA", dir: [-.39, .92] },
    "line-t2": { fwd: "T2 VESPUCCI", rev: "T2 LAVAGNINI", dir: [-1, .1] },
  },
  colectivo: {
    "line-bus-2": { fwd: "2 BELGRANO", rev: "2 LORIA", dir: [-.83, .56] },
    "line-bus-19": { fwd: "19 LAMBARE", rev: "19 RIVADAVIA", dir: [-.76, -.65] },
    "line-bus-24-1": { fwd: "24 PRINGLES", rev: "24 GALLO", dir: [-.99, -.17] },
    "line-bus-26": { fwd: "26 CORRIENTES", rev: "26 BELGRANO", dir: [.68, -.73] },
    "line-bus-86r3": { fwd: "86 PARQUE RIV", rev: "86 RIVADAVIA", dir: [-.9, .43] },
    "line-bus-132f": { fwd: "132 LORIA", rev: "132 YRIGOYEN", dir: [.98, -.21] },
    "line-bus-146": { fwd: "146 PRINGLES", rev: "146 BILLINGHURST", dir: [-1, .03] },
    "line-bus-168": { fwd: "168 GASCON", rev: "168 SARMIENTO", dir: [-.84, -.55] },
  },
};

function isReverse(pose: TrafficPose, dir: readonly [number, number]): boolean {
  if (typeof pose.nextStop === "string" && pose.nextStop.endsWith("-r")) return true;
  if (typeof pose.stop === "string" && pose.stop.endsWith("-r")) return true;
  if (typeof pose.heading === "number" && Number.isFinite(pose.heading)) {
    return Math.cos(pose.heading) * dir[0] + Math.sin(pose.heading) * dir[1] < 0;
  }
  return false;
}

/** Short route code for rear route-number boxes (for example "M42" from "M42 CROSSTOWN"). */
export function shortTransitSign(sign: string): string {
  const space = sign.indexOf(" ");
  return space > 0 ? sign.slice(0, space) : sign;
}

/** Resolves the destination text shown on a vehicle's LED display boards. */
export function transitDestination(model: string, pose: TrafficPose): string | undefined {
  if (model === "sbahn-br481") return br481Destination(pose);
  if (model === "ns-sng-detailed") return nsSngDestination(pose);
  if (typeof pose.service !== "string" || !pose.service) return undefined;
  const serviceId = pose.service.startsWith("line-") ? pose.service : `line-${pose.service}`;
  const entry = ROUTES_BY_MODEL[model]?.[serviceId];
  if (entry) return isReverse(pose, entry.dir) ? entry.rev : entry.fwd;
  const token = serviceId.replace(/^line-(?:bus-|tram-)?/i, "").replace(/[^a-z0-9]+/gi, " ").trim().toUpperCase();
  if (!token) return undefined;
  return model === "gvb-15g" || model === "bvg-flexity" || model === "sirio-tram" ? `${token} TRAM` : `${token} BUS`;
}
