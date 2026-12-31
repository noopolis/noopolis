import { CITY_UNIT } from "@noopolis/model";

/** Street coordinates are horizontal. A person's position also has height. */
export function incidentPoint(value: unknown): [number, number] | undefined {
  const point = (value as { at?: unknown } | null)?.at;
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) ? [point[0], point[1]] : undefined;
}

export function incidentMinute(value: unknown): number | undefined {
  const minute = (value as { minute?: unknown } | null)?.minute;
  return typeof minute === "number" && Number.isFinite(minute) ? minute : undefined;
}

export function seesIncident(at: number[] | undefined, value: unknown): boolean {
  const point = incidentPoint(value);
  return !!point && !!at && Math.hypot(at[0]! - point[0], at[2]! - point[1]) * CITY_UNIT <= 30;
}

export function findIncident([x, z]: readonly [number, number]): void {
  window.dispatchEvent(new CustomEvent("noopolis:camera-pose", { detail: { cityAnchor: [x, .32, z], ground: true, zoom: 50, tilt: .8 } }));
}
