// Everyday and entertainment city venues: room layouts, interior furnishings,
// rooftop signage finishes, and street-level exterior details.
import type { MeshSink } from "./city-solids.ts";

export const EVERYDAY_VENUE_USES = ["cafe", "cinema", "gym", "clinic", "grocery"] as const;
export type EverydayVenueUse = (typeof EVERYDAY_VENUE_USES)[number];

export type VenueRoomSpec = readonly [type: string, name: string, count: number, perFloor: number];

// Venues for visitors get rooms for their guests, not only desks for their staff.
export const VENUE_ROOM_SPECS: Readonly<Record<string, VenueRoomSpec>> = {
  mall: ["shop", "Shop", 6, 3],
  restaurant: ["dining", "Dining room", 2, 2],
  cafe: ["cafe", "Coffee bar", 2, 2],
  cinema: ["cinema", "Screening hall", 2, 2],
  gym: ["gym", "Gym floor", 2, 2],
  clinic: ["clinic", "Exam room", 2, 2],
  grocery: ["grocery", "Grocery aisle", 2, 2],
};

export function venueRoomSpec(use: string | undefined): VenueRoomSpec | undefined {
  return use ? VENUE_ROOM_SPECS[use] : undefined;
}

export function isVisitorVenueUse(use: string | undefined): boolean {
  return !!use && Object.hasOwn(VENUE_ROOM_SPECS, use);
}

// Enamel face and painted metal return finishes for roof signs.
export const VENUE_SIGN_FINISHES: Readonly<Record<EverydayVenueUse, readonly [face: string, metal: string]>> = {
  cafe: ["#f7d09c", "#6e4633"],
  cinema: ["#ffb48f", "#6e3241"],
  gym: ["#a2e5c6", "#2f6b5a"],
  clinic: ["#a8e3f4", "#376d84"],
  grocery: ["#c9e99b", "#4c723b"],
};

export interface VenueExteriorStyle {
  width: number;
  wall: string;
  trim: string;
  roof: string;
  noun: string;
}

export const VENUE_EXTERIOR_STYLES: Readonly<Record<EverydayVenueUse, VenueExteriorStyle>> = {
  cafe: { width: 5.5, wall: "#e2c8a7", trim: "#9a573d", roof: "#7c675a", noun: "cafe" },
  cinema: { width: 6.1, wall: "#c79e8d", trim: "#8f3f4c", roof: "#5d5a63", noun: "cinema" },
  gym: { width: 5.9, wall: "#cbd5cb", trim: "#468975", roof: "#748b84", noun: "gym" },
  clinic: { width: 5.8, wall: "#e3e9df", trim: "#518a96", roof: "#9db7b8", noun: "clinic" },
  grocery: { width: 5.8, wall: "#dfd3b0", trim: "#628c4b", roof: "#7c8d6a", noun: "grocery" },
};

const roomFloors: Readonly<Record<string, string>> = {
  cafe: "#d7bfa0",
  cinema: "#6f6b74",
  gym: "#9eb3aa",
  clinic: "#d5e0d8",
  grocery: "#cfd4be",
};

export function venueFloorColor(roomType: string | undefined): string | undefined {
  return roomType ? roomFloors[roomType] : undefined;
}

function cafeRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Espresso counter along the far wall with machine and pastry case.
  m.box(x - 0.35, 0.14, far + 0.85, 3.1, 0.86, 0.72, "#7f5841");
  m.box(x - 0.35, 1.0, far + 0.85, 3.22, 0.08, 0.8, "#ebd8ba");
  m.box(x - 1.2, 1.08, far + 0.82, 0.68, 0.42, 0.44, "#5d686b");
  m.box(x + 0.55, 1.08, far + 0.85, 0.96, 0.36, 0.52, "#b8d4cf");
  // Two bistro tables with chairs flanking the center walkway.
  for (const side of [-1, 1]) {
    const tx = x + side * 1.75;
    const tz = z + 0.75;
    m.box(tx, 0.14, tz, 0.22, 0.62, 0.22, "#6a584a");
    m.oval(tx, 0.78, tz, 0.92, 0.92, "#d8b384", 12);
    m.oval(tx, 0.81, tz, 0.18, 0.18, "#f2e5cb", 8);
    for (const dx of [-0.66, 0.66]) {
      m.box(tx + dx, 0.14, tz, 0.36, 0.44, 0.36, "#9e6b4f");
    }
  }
}

function cinemaRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Projection screen on the far wall.
  m.box(x, 0.72, far + 0.24, 4.9, 1.32, 0.14, "#3b3a42");
  m.box(x, 0.82, far + 0.33, 4.45, 1.08, 0.05, "#e6e2cf");
  // Two tiered rows of theater seats facing the screen, keeping a center aisle clear.
  for (const [rowIdx, dz] of [0.15, 1.35].entries()) {
    const baseY = 0.14 + rowIdx * 0.14;
    for (const side of [-1, 1]) {
      for (let s = 0; s < 2; s++) {
        const sx = x + side * (1.1 + s * 0.88);
        m.box(sx, baseY, z + dz, 0.68, 0.36, 0.54, "#8d3f4a");
        m.box(sx, baseY + 0.36, z + dz + 0.22, 0.68, 0.42, 0.12, "#a54d58");
      }
    }
  }
}

function gymRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Rubber workout mat strip.
  m.ground(x, z + 0.1, 4.9, 3.6, 0.148, "#6b7d79");
  // Two treadmill stations on the left.
  for (const tz of [far + 1.15, z + 0.55]) {
    const tx = x - 1.75;
    m.box(tx, 0.15, tz, 0.72, 0.14, 1.38, "#4b5558");
    m.box(tx, 0.29, tz - 0.56, 0.68, 0.82, 0.14, "#5c7072");
    m.box(tx, 1.05, tz - 0.54, 0.64, 0.16, 0.28, "#8dbab0");
  }
  // Weight bench and dumbbell rack on the right.
  m.box(x + 1.65, 0.15, z + 0.55, 0.58, 0.38, 1.45, "#506466");
  m.box(x + 1.65, 0.53, z + 0.55, 0.54, 0.1, 1.38, "#c27b5c");
  m.box(x + 1.75, 0.15, far + 0.72, 1.45, 0.58, 0.46, "#5d686b");
  for (let i = -1; i <= 1; i++) {
    m.box(x + 1.75 + i * 0.42, 0.74, far + 0.72, 0.28, 0.14, 0.16, "#3c4648");
  }
}

function clinicRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Reception desk on the left side.
  m.box(x - 1.75, 0.14, far + 1.1, 1.65, 0.82, 0.7, "#b6cbc4");
  m.box(x - 1.75, 0.96, far + 1.1, 1.75, 0.08, 0.78, "#eef2e6");
  m.box(x - 1.75, 1.04, far + 1.0, 0.58, 0.36, 0.08, "#59757c");
  // Examination table and medical cabinet on the right.
  m.box(x + 1.65, 0.14, z + 0.25, 0.92, 0.52, 1.85, "#8ca39d");
  m.box(x + 1.65, 0.66, z + 0.25, 0.88, 0.14, 1.8, "#f0f2e8");
  m.box(x + 1.65, 0.8, z - 0.45, 0.72, 0.12, 0.36, "#d5e4e2");
  m.box(x + 1.75, 0.14, far + 0.52, 1.2, 1.15, 0.46, "#dce5de");
  m.box(x + 1.75, 0.82, far + 0.76, 0.34, 0.1, 0.04, "#518a96");
  m.box(x + 1.75, 0.7, far + 0.76, 0.1, 0.34, 0.04, "#518a96");
}

function groceryRoom(m: MeshSink, x: number, z: number, far: number): void {
  // Two stocked grocery shelving aisles flanking the center path.
  const goods = ["#c97754", "#89ab68", "#dfb567", "#7ca2a6"];
  for (const side of [-1, 1]) {
    const sx = x + side * 1.85;
    m.box(sx, 0.14, z - 0.1, 0.74, 1.12, 3.1, "#c8b38c");
    for (let i = 0; i < 4; i++) {
      const gz = z - 1.15 + i * 0.72;
      m.box(sx, 1.26, gz, 0.58, 0.24, 0.52, goods[(i + (side > 0 ? 2 : 0)) % goods.length] ?? "#89ab68");
    }
  }
  // Checkout counter near the back wall.
  m.box(x, 0.14, far + 0.68, 1.85, 0.84, 0.62, "#718d69");
  m.box(x, 0.98, far + 0.68, 1.95, 0.08, 0.68, "#e6dfc6");
}

export function furnishVenueRoom(m: MeshSink, roomType: string | undefined, x: number, z: number, far: number): boolean {
  switch (roomType) {
    case "cafe":
      cafeRoom(m, x, z, far);
      return true;
    case "cinema":
      cinemaRoom(m, x, z, far);
      return true;
    case "gym":
      gymRoom(m, x, z, far);
      return true;
    case "clinic":
      clinicRoom(m, x, z, far);
      return true;
    case "grocery":
      groceryRoom(m, x, z, far);
      return true;
    default:
      return false;
  }
}

export interface VenueFacadeMesh {
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string): void;
  oval(x: number, y: number, z: number, w: number, d: number, color: string, segments?: number): void;
  ground(x: number, z: number, w: number, d: number, y: number, color: string): void;
  roof(x: number, y: number, z: number, w: number, h: number, d: number, color: string, ridge: string, slope?: number): void;
  face(points: [number, number, number][], color: string, light?: number): void;
  crown(x: number, y: number, z: number, radius: number, height: number, color: string): void;
}

function stripedAwning(m: VenueFacadeMesh, x: number, fz: number, front: number, w: number, colors: readonly [string, string]): void {
  const stripes = 7;
  const span = w * 0.82;
  const step = span / stripes;
  for (let i = 0; i < stripes; i++) {
    const xx = x - span / 2 + (i + 0.5) * step;
    const col = colors[i % 2] ?? colors[0];
    m.face(
      [
        [xx - step / 2, 1.72, fz],
        [xx + step / 2, 1.72, fz],
        [xx + step / 2, 1.34, fz + front * 0.95],
        [xx - step / 2, 1.34, fz + front * 0.95],
      ],
      col,
    );
    m.box(xx, 1.18, fz + front * 0.95, step, 0.16, 0.06, col);
  }
}

export function drawVenueFacade(
  m: VenueFacadeMesh,
  p: { x: number; z: number; side: number; use?: unknown },
  w: number,
  d: number,
  roofY: number,
): boolean {
  const x = p.x;
  const z = p.z;
  const front = -p.side;
  const fz = z + (front * d) / 2;
  switch (p.use) {
    case "cafe": {
      stripedAwning(m, x, fz, front, w, ["#9a573d", "#f1dfb9"]);
      for (const side of [-1, 1]) {
        const tx = x + side * 1.55;
        const tz = fz + front * 0.65;
        m.box(tx, 0.33, tz, 0.14, 0.48, 0.14, "#6c5647");
        m.oval(tx, 0.82, tz, 0.68, 0.68, "#d9b484", 10);
      }
      return true;
    }
    case "cinema": {
      // Glowing marquee canopy and poster frames.
      m.box(x, 1.48, fz + front * 0.45, w * 0.72, 0.44, 0.88, "#6e3241");
      m.box(x, 1.54, fz + front * 0.91, w * 0.66, 0.28, 0.06, "#ffe4a8");
      for (const side of [-1, 1]) {
        m.box(x + side * (w * 0.32), 0.72, fz + front * 0.08, 0.62, 0.86, 0.08, "#4c353e");
        m.box(x + side * (w * 0.32), 0.78, fz + front * 0.13, 0.48, 0.7, 0.04, "#e3a97e");
      }
      m.box(x, roofY + 0.18, z - front * 0.35, w * 0.46, 0.56, d * 0.42, "#5d5a63");
      return true;
    }
    case "gym": {
      // Skylight monitor on the roof and bold accent trim band.
      m.box(x, roofY + 0.18, z, w * 0.64, 0.42, d * 0.48, "#6f8a85");
      m.ground(x, z, w * 0.56, d * 0.4, roofY + 0.61, "#a2d4ca");
      m.box(x, 1.42, fz + front * 0.14, w * 0.84, 0.16, 0.24, "#468975");
      return true;
    }
    case "clinic": {
      // Crisp medical cross emblem above the entrance and flat canopy.
      m.box(x, 1.78, fz + front * 0.12, 0.66, 0.2, 0.12, "#4b8591");
      m.box(x, 1.56, fz + front * 0.13, 0.2, 0.64, 0.13, "#4b8591");
      m.box(x, 1.26, fz + front * 0.36, 2.1, 0.12, 0.72, "#9db7b8");
      return true;
    }
    case "grocery": {
      stripedAwning(m, x, fz, front, w, ["#5d8a4b", "#f0e4c2"]);
      for (const side of [-1, 1]) {
        m.box(x + side * 1.55, 0.34, fz + front * 0.56, 1.05, 0.42, 0.48, "#b78d5f");
        for (let i = 0; i < 3; i++) {
          m.crown(
            x + side * 1.55 - 0.3 + i * 0.3,
            0.74,
            fz + front * 0.58,
            0.13,
            0.18,
            i % 2 === 0 ? "#85a85f" : "#cc7c52",
          );
        }
      }
      return true;
    }
    default:
      return false;
  }
}
