import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { LandingShot } from "./landing-shots.ts";

const execFileAsync = promisify(execFile);
const MAX_VIDEO_BYTES = 1_500_000;

export async function encodeFlyover(
  framesDir: string,
  outDir: string,
  shot: LandingShot,
): Promise<{ webmBytes: number; mp4Bytes: number }> {
  const webmPath = path.join(outDir, `${shot.id}.webm`);
  const mp4Path = path.join(outDir, `${shot.id}.mp4`);
  const pattern = path.join(framesDir, "frame-%04d.png");

  let av1Crf = shot.av1Crf ?? 40;
  for (let attempt = 0; attempt < 6; attempt++) {
    await execFileAsync("ffmpeg", [
      "-y", "-framerate", String(shot.fps), "-i", pattern, "-pix_fmt", "yuv420p",
      "-c:v", "libsvtav1", "-crf", String(av1Crf), "-preset", "7", "-g", String(shot.fps * 2), "-an", webmPath,
    ]);
    if ((await stat(webmPath)).size <= MAX_VIDEO_BYTES) break;
    av1Crf += 4;
  }

  let h264Crf = shot.h264Crf ?? 28;
  for (let attempt = 0; attempt < 6; attempt++) {
    await execFileAsync("ffmpeg", [
      "-y", "-framerate", String(shot.fps), "-i", pattern, "-pix_fmt", "yuv420p",
      "-c:v", "libx264", "-profile:v", "high", "-level", "4.1", "-crf", String(h264Crf),
      "-preset", "medium", "-g", String(shot.fps * 2), "-movflags", "+faststart", "-an", mp4Path,
    ]);
    if ((await stat(mp4Path)).size <= MAX_VIDEO_BYTES) break;
    h264Crf += 2;
  }

  const [webmStat, mp4Stat] = await Promise.all([stat(webmPath), stat(mp4Path)]);
  if (webmStat.size > MAX_VIDEO_BYTES || mp4Stat.size > MAX_VIDEO_BYTES) {
    throw Error(`${shot.id} still exceeds the video size limit after encoding.`);
  }
  return { webmBytes: webmStat.size, mp4Bytes: mp4Stat.size };
}
