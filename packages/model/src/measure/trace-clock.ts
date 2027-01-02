export function formatClock(seconds: number): string {
  const s = ((Math.floor(seconds) % 86400) + 86400) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return hh + ":" + mm + ":" + ss;
}

// A tick alone gives an elapsed time. It cannot tell us that a person spoke before noon.
export function declaredMinute(minute: number | undefined, raw: unknown): { declaredMinute?: number } {
  if (minute === undefined || !Number.isInteger(minute) || minute < 0 || minute >= 1440) return {};
  if (raw !== undefined) {
    const time = typeof raw === "string" && /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/u.exec(raw);
    if (!time || Number(time[1]) * 60 + Number(time[2]) !== minute) return {};
  }
  return { declaredMinute: minute };
}
