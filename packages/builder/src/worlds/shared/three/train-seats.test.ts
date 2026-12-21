import { beforeAll, afterEach, expect, it } from "vitest";
import { pinQuality } from "../../core/index.ts";
import { CITY_UNIT } from "@noopolis/model";
import { bone, eyeCamera, robotSeatHeight, trafficPoint } from "../layout/index.ts";
import { preloadBodyModels } from "./body-models.ts";
import { cityMesh } from "./city-mesh.ts";
import { robotBodyFrame } from "./robot-body-render.ts";
import { bindFleetPart, loadVehicleFile } from "./vehicle-assets.ts";
import { fleetPassengerSeats, vehicleFrame } from "./vehicle-frame.ts";
import type { TrafficInstance, TrafficPose } from "./traffic-models.ts";

beforeAll(async () => {
  await Promise.all([
    preloadBodyModels(["people-mid", "people-near"]),
    loadVehicleFile("sbahn-br481-near"),
    loadVehicleFile("sbahn-br481-far"),
  ]);
});

afterEach(() => pinQuality(null));

function sbahnCar(pose: TrafficPose, index = 0, count = 8, looks?: (id: string) => "person" | "robot"): TrafficInstance {
  const unit = 1 / CITY_UNIT, raw = cityMesh();
  raw.radius = 10;
  const mesh = bindFleetPart(raw, { name: "sbahn-br481", section: index === 0 || index === count - 1 ? "cab" : "middle", unit: 1, tail: index === count - 1 });
  return {
    id: `s7/${index}`, mode: "train", model: "train", at: [0, 0, 0], heading: 0, turn: [1, 0], scale: unit, step: 0, ink: [1, 1, 1], mesh,
    fleet: { pose, index, count, ...(looks && { looks }) },
  };
}

it("renders seated S-Bahn passengers as distinct clothed humans within seat, floor, glass and roof bounds", () => {
  pinQuality("high");
  const passengers = ["anna", "lukas", "marta", "jonas", "katja", "felix", "nina", "paul", "clara", "tim", "sofia", "ben"];
  const pose: TrafficPose = { id: "s7", mode: "rail", vehicleModel: "sbahn-br481", passengers, riderCount: 12 };
  const car = sbahnCar(pose, 0, 1, () => "person");
  // Close through-window camera looking into the near side of the S-Bahn car.
  const camera = eyeCamera([0, 2.0 / CITY_UNIT, 16.0 / CITY_UNIT], 0, .05, 50, 1280, 720);
  const [drawn] = vehicleFrame([car], camera)!;
  expect(drawn!.riders).toHaveLength(12);
  // Every rider uses the human person look (never stand-in robot), with transit rest tag and staggered bays.
  for (const rider of drawn!.riders!) {
    expect(rider.look?.look).toBe("person");
    expect(rider.rest?.kind).toBe("transit");
  }
  // Both left and right sides are populated and adjacent 0.61 m seats are not stacked at 12/30 occupancy.
  const left = drawn!.riders!.filter((r) => r.at[2]! < 0).map((r) => r.at[0]! * CITY_UNIT).sort((a, b) => a - b);
  const right = drawn!.riders!.filter((r) => r.at[2]! > 0).map((r) => r.at[0]! * CITY_UNIT).sort((a, b) => a - b);
  expect(left.length).toBeGreaterThanOrEqual(5);
  expect(right.length).toBeGreaterThanOrEqual(5);
  for (let i = 1; i < left.length; i++) expect(left[i]! - left[i - 1]!).toBeGreaterThan(1.0);
  for (let i = 1; i < right.length; i++) expect(right[i]! - right[i - 1]!).toBeGreaterThan(1.0);

  const frame = robotBodyFrame(camera, cityMesh(), null, [drawn!], 64, null, { idle: 12, tick: 10 });
  const byId = new Map<string, typeof frame.traffic>();
  for (const part of frame.traffic ?? []) {
    if (!part.id || !passengers.includes(part.id)) continue;
    const list = byId.get(part.id) ?? [];
    list.push(part);
    byId.set(part.id, list);
  }
  expect(byId.size).toBe(12);
  const poseSignatures = new Set<string>();
  for (const [id, parts] of byId) {
    // Detailed posed parts (not single static fallback clones) with varied poses.
    expect(parts!.length, id).toBeGreaterThan(1);
    const first = parts![0]!;
    expect("pose" in first && first.pose, id).toBeTruthy();
    if ("pose" in first && first.pose) {
      const h = bone.head * 12, r = bone.hand[1]! * 12;
      poseSignatures.add([...first.pose.slice(h, h + 12), ...first.pose.slice(r, r + 12)].map((n) => n.toFixed(3)).join(","));
    }
    // Check real posed vertices stay inside the carriage floor, backrest, side glass and roof.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxAbsZ = 0;
    const rider = drawn!.riders!.find((r) => r.id === id)!;
    const seatX = rider.at[0]! * CITY_UNIT;
    for (const part of parts!) {
      if (!("pose" in part) || !part.pose) continue;
      for (const face of part.mesh.faces) for (const pt of face.points) {
        const w = trafficPoint(pt, part);
        const mx = w[0]! * CITY_UNIT - seatX, my = w[1]! * CITY_UNIT, mz = w[2]! * CITY_UNIT;
        minX = Math.min(minX, mx); maxX = Math.max(maxX, mx);
        minY = Math.min(minY, my); maxY = Math.max(maxY, my);
        maxAbsZ = Math.max(maxAbsZ, Math.abs(mz));
      }
    }
    expect(minX, `${id} backrest clearance`).toBeGreaterThanOrEqual(-.20);
    expect(maxX, `${id} legroom clearance`).toBeLessThanOrEqual(.60);
    expect(minY, `${id} floor contact`).toBeGreaterThanOrEqual(.98);
    expect(minY, `${id} floor grounded`).toBeLessThanOrEqual(1.06);
    expect(maxY, `${id} ceiling clearance`).toBeLessThan(2.60);
    expect(maxAbsZ, `${id} side glass clearance`).toBeLessThan(1.48);
  }
  expect(poseSignatures.size).toBeGreaterThan(4);
});

it("preserves explicitly configured robot riders and defaults unspecified seats to person", () => {
  pinQuality("high");
  const pose: TrafficPose = { id: "s7", mode: "rail", vehicleModel: "sbahn-br481", passengers: ["bot-1", "human-1"], riderCount: 2 };
  const camera = eyeCamera([0, 2.0 / CITY_UNIT, 16.0 / CITY_UNIT], 0, .05, 50, 1280, 720);
  const [mixed] = vehicleFrame([sbahnCar(pose, 0, 1, (id) => (id === "bot-1" ? "robot" : "person"))], camera)!;
  const bot = mixed!.riders!.find((r) => r.id === "bot-1")!;
  const human = mixed!.riders!.find((r) => r.id === "human-1")!;
  expect(bot.look).toBeUndefined();
  expect(bot.rest).toBeUndefined();
  expect(human.look?.look).toBe("person");
  expect(human.rest?.kind).toBe("transit");

  // Unspecified looks default to clothed human passengers.
  const [unspecified] = vehicleFrame([sbahnCar(pose, 0, 1)], camera)!;
  for (const rider of unspecified!.riders!) {
    expect(rider.look?.look).toBe("person");
    expect(rider.rest?.kind).toBe("transit");
  }
});

it("keeps fleetPassengerSeats reservations stable while suppressing walkingPassengers during render", () => {
  pinQuality("high");
  const passengers = Array.from({ length: 16 }, (_, i) => `rider-${i}`);
  const basePose: TrafficPose = { id: "s7", mode: "rail", vehicleModel: "sbahn-br481", passengers, riderCount: 16 };
  const car = sbahnCar(basePose, 1, 8, () => "person");
  const seats = fleetPassengerSeats(basePose, 1, 8, car.mesh);
  expect(seats).toHaveLength(2);
  for (const seat of seats) {
    expect(seat.level).toBeCloseTo(1.46, 3);
    expect(seat.floor).toBeCloseTo(1.0, 3);
    expect(Math.abs(seat.cross)).toBeCloseTo(1.069, 3);
    expect(seat.heading).toBe(0);
  }
  // Adding walkingPassengers must not shift reservations in fleetPassengerSeats, but must suppress them in vehicleFrame.
  const walking = [seats[0]!.id];
  const midDwellPose: TrafficPose = { ...basePose, walkingPassengers: walking };
  expect(fleetPassengerSeats(midDwellPose, 1, 8, car.mesh)).toEqual(seats);

  const camera = eyeCamera([0, 2.0 / CITY_UNIT, 16.0 / CITY_UNIT], 0, .05, 50, 1280, 720);
  const [drawn] = vehicleFrame([sbahnCar(midDwellPose, 1, 8, () => "person")], camera)!;
  expect(drawn!.riders!.map((r) => r.id)).toEqual([seats[1]!.id]);
  expect(drawn!.riders![0]!.at[0]! * CITY_UNIT).toBeCloseTo(seats[1]!.along, 3);
  expect(drawn!.riders![0]!.at[1]! * CITY_UNIT + robotSeatHeight * drawn!.riders![0]!.scale / drawn!.riders![0]!.look!.scale * CITY_UNIT).toBeCloseTo(1.46, 1);

  // Replay determinism: identical input yields identical reservations and rider positions.
  const [replay] = vehicleFrame([sbahnCar(midDwellPose, 1, 8, () => "person")], camera)!;
  expect(replay!.riders!.map((r) => ({ id: r.id, at: r.at, scale: r.scale }))).toEqual(
    drawn!.riders!.map((r) => ({ id: r.id, at: r.at, scale: r.scale })),
  );
});

it("keeps open door vestibules and neighboring high-density seats clear of knees and legs", () => {
  pinQuality("high");
  const passengers = Array.from({ length: 30 }, (_, i) => `commuter-${i}`);
  const pose: TrafficPose = { id: "s7", mode: "rail", vehicleModel: "sbahn-br481", passengers, riderCount: 30 };
  const car = sbahnCar(pose, 0, 1, () => "person");
  const camera = eyeCamera([0, 2.0 / CITY_UNIT, 16.0 / CITY_UNIT], 0, .05, 50, 1280, 720);
  // Excludes the four vestibule-adjacent seats (±6.0 m doors, 1.3 m wide) leaving 26 clear cab seats, even with open doors (doors: []).
  const openRaw = cityMesh();
  openRaw.radius = 10;
  const openCar: TrafficInstance = { ...car, mesh: bindFleetPart(openRaw, { name: "sbahn-br481", section: "cab", unit: 1, doors: [] }) };
  const [drawn] = vehicleFrame([openCar], camera)!;
  expect(drawn!.riders).toHaveLength(26);
  const frame = robotBodyFrame(camera, cityMesh(), null, [drawn!], 64, null, { idle: 14, tick: 10 });
  const doors = [-6.0, 6.0], halfDoor = 0.65;
  for (const rider of drawn!.riders!) {
    const parts = (frame.traffic ?? []).filter((p) => p.id === rider.id);
    expect(parts.length, rider.id).toBeGreaterThan(1);
    let minX = Infinity, maxX = -Infinity;
    for (const part of parts) {
      if (!("pose" in part) || !part.pose) continue;
      for (const face of part.mesh.faces) for (const pt of face.points) {
        const wx = trafficPoint(pt, part)[0]! * CITY_UNIT;
        minX = Math.min(minX, wx);
        maxX = Math.max(maxX, wx);
      }
    }
    for (const door of doors) {
      const overlapsDoor = maxX > door - halfDoor && minX < door + halfDoor;
      expect(overlapsDoor, `${rider.id} [${minX.toFixed(2)}, ${maxX.toFixed(2)}] overlaps door ${door}`).toBe(false);
    }
    // Stays clear of the seat backrest 0.61 m ahead (backrest starts at along + 0.41 m).
    const seatX = rider.at[0]! * CITY_UNIT;
    expect(maxX - seatX, `${rider.id} knee clearance`).toBeLessThanOrEqual(.48);
  }
});

it("preserves null holes in pose.railSeats and spreads initial seats across both door halves", () => {
  pinQuality("high");
  const railSeats: (string | null)[] = ["r-0", null, "r-2", "r-3", null, "r-5"];
  const pose: TrafficPose = { id: "s7", mode: "rail", vehicleModel: "sbahn-br481", railSeats };
  const car = sbahnCar(pose, 0, 1, () => "person");
  const seats = fleetPassengerSeats(pose, 0, 1, car.mesh);
  expect(seats.map((s) => s.id)).toEqual(["r-0", "r-2", "r-3", "r-5"]);
  // Removing r-0 (turning slot 0 to null) must not shift r-2, r-3 or r-5.
  const shiftedPose: TrafficPose = { ...pose, railSeats: [null, null, "r-2", "r-3", null, "r-5"] };
  const after = fleetPassengerSeats(shiftedPose, 0, 1, car.mesh);
  expect(after).toEqual(seats.slice(1));
  // First two seats per car occupy opposite ends (both -6 m and +6 m doorways).
  const two = fleetPassengerSeats({ ...pose, railSeats: ["a", "b"] }, 0, 1, car.mesh);
  expect(two).toHaveLength(2);
  expect(two[0]!.along).toBeLessThan(0);
  expect(two[1]!.along).toBeGreaterThan(0);
});
