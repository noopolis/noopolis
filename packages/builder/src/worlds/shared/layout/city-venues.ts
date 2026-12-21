// Everyday and entertainment city venues: rooftop signage finishes and street-level exterior details. Their rooms
// are venue-programs.ts.
export const EVERYDAY_VENUE_USES = ["cafe", "cinema", "gym", "clinic", "grocery", "bakery", "bar", "pharmacy", "community-centre"] as const;
export type EverydayVenueUse = (typeof EVERYDAY_VENUE_USES)[number];

// Enamel face and painted metal return finishes for roof signs.
export const VENUE_SIGN_FINISHES: Readonly<Record<EverydayVenueUse, readonly [face: string, metal: string]>> = {
  cafe: ["#f7d09c", "#6e4633"],
  cinema: ["#ffb48f", "#6e3241"],
  gym: ["#a2e5c6", "#2f6b5a"],
  clinic: ["#a8e3f4", "#376d84"],
  grocery: ["#c9e99b", "#4c723b"],
  bakery: ["#f8dca6", "#8a5a33"],
  bar: ["#f2b8a0", "#4a2f3a"],
  pharmacy: ["#b8eccd", "#2f7a52"],
  "community-centre": ["#cfe0f4", "#3f5f86"],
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
  bakery: { width: 5.5, wall: "#eadbbd", trim: "#a8643a", roof: "#80685a", noun: "bakery" },
  bar: { width: 5.6, wall: "#b99a8a", trim: "#5a2f3a", roof: "#5d555b", noun: "bar" },
  pharmacy: { width: 5.6, wall: "#e6ece4", trim: "#3f8a5e", roof: "#9db7a8", noun: "pharmacy" },
  "community-centre": { width: 6.2, wall: "#d9d4c4", trim: "#4f6f96", roof: "#7c8592", noun: "community centre" },
};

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
    case "bakery": {
      stripedAwning(m, x, fz, front, w, ["#a8643a", "#f6e6c4"]);
      m.box(x + 1.55, 0.34, fz + front * 0.5, 1.0, 0.4, 0.42, "#b98656");
      return true;
    }
    case "bar": {
      m.box(x, 1.5, fz + front * 0.4, w * 0.7, 0.16, 0.8, "#4a2f3a");
      m.box(x, 1.45, fz + front * 0.81, w * 0.66, 0.06, 0.04, "#ffcf8a");
      return true;
    }
    case "community-centre": {
      m.box(x, 1.3, fz + front * 0.4, 2.6, 0.12, 0.8, "#4f6f96");
      for (const side of [-1, 1]) m.box(x + side * 1.2, 0.14, fz + front * 0.75, 0.1, 1.16, 0.1, "#3f5f86");
      return true;
    }
    case "pharmacy":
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
