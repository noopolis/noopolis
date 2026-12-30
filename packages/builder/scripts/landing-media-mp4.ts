// Pure ISO BMFF (MP4) duration header parser: inspects mvhd, tkhd, mdhd, and elst boxes directly so corrupt headers
// cannot hide behind ffprobe falling back to packet timestamps.

export function mp4HeaderDurations(buf: Buffer): Record<string, number> {
  const out: Record<string, number> = {};
  let movieTs = 0;
  const walk = (start: number, end: number): void => {
    for (let pos = start; pos + 8 <= end;) {
      let size = buf.readUInt32BE(pos), hdr = 8;
      const type = buf.toString("ascii", pos + 4, pos + 8);
      if (size === 1 && pos + 16 <= end) { size = Number(buf.readBigUInt64BE(pos + 8)); hdr = 16; }
      else if (size === 0) size = end - pos;
      if (size < hdr || pos + size > end) break;
      const body = pos + hdr, next = pos + size;
      if (type === "moov" || type === "trak" || type === "mdia" || type === "edts") walk(body, next);
      else if (type === "mvhd" && body + 20 <= next) {
        const v = buf[body];
        movieTs = v === 1 ? buf.readUInt32BE(body + 20) : buf.readUInt32BE(body + 12);
        const dur = v === 1 ? Number(buf.readBigUInt64BE(body + 24)) : buf.readUInt32BE(body + 16);
        out["mvhd"] = movieTs > 0 ? dur / movieTs : NaN;
      } else if (type === "tkhd" && body + 24 <= next) {
        const v = buf[body];
        const dur = v === 1 ? Number(buf.readBigUInt64BE(body + 28)) : buf.readUInt32BE(body + 20);
        out["tkhd"] = movieTs > 0 ? dur / movieTs : NaN;
      } else if (type === "mdhd" && body + 20 <= next) {
        const v = buf[body];
        const ts = v === 1 ? buf.readUInt32BE(body + 20) : buf.readUInt32BE(body + 12);
        const dur = v === 1 ? Number(buf.readBigUInt64BE(body + 24)) : buf.readUInt32BE(body + 16);
        out["mdhd"] = ts > 0 ? dur / ts : NaN;
      } else if (type === "elst" && body + 8 <= next) {
        const v = buf[body], count = buf.readUInt32BE(body + 4), step = v === 1 ? 20 : 12;
        let p = body + 8, sum = 0;
        for (let i = 0; i < count && p + step <= next; i++, p += step) {
          const seg = v === 1 ? Number(buf.readBigUInt64BE(p)) : buf.readUInt32BE(p);
          const media = v === 1 ? Number(buf.readBigInt64BE(p + 8)) : buf.readInt32BE(p + 4);
          if (media >= 0) sum += seg;
        }
        out["elst"] = movieTs > 0 ? sum / movieTs : NaN;
      }
      pos = next;
    }
  };
  walk(0, buf.length);
  return out;
}
