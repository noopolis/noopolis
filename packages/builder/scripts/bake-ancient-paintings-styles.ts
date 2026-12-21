// Procedural 256x256 RGBA painters for the Four Pompeian Styles and neutral Roman plaster dado.
import { ATLAS_SIZE, Canvas, addPlasterGrain, bevelBlock, marbleFill } from "./bake-ancient-paintings-canvas.ts";

/** Layer 0: First Pompeian Style (Incrustation / painted stucco marble masonry blocks). */
export function paintStyle1Incrustation(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [218, 200, 174]);
  cv.fillRect(0, 0, 256, 26, [226, 210, 184]);
  for (let x = 0; x < 256; x += 8) cv.fillRect(x + 2, 4, 4, 8, [132, 114, 94], 0.8);
  cv.fillRect(0, 14, 256, 4, [242, 232, 212]);
  cv.fillRect(0, 18, 256, 3, [120, 96, 78]);
  cv.fillRect(0, 21, 256, 5, [136, 76, 62]);
  bevelBlock(cv, 2, 28, 124, 32, [196, 152, 122], [122, 64, 52], 11);
  bevelBlock(cv, 130, 28, 124, 32, [214, 174, 102], [156, 102, 54], 12);
  bevelBlock(cv, 2, 62, 82, 32, [142, 154, 128], [86, 98, 76], 13);
  bevelBlock(cv, 86, 62, 84, 32, [156, 66, 52], [96, 38, 30], 14);
  bevelBlock(cv, 172, 62, 82, 32, [218, 198, 168], [164, 138, 108], 15);
  cv.fillRect(0, 96, 256, 4, [240, 228, 204]);
  cv.fillRect(0, 100, 256, 4, [118, 96, 78]);
  bevelBlock(cv, 2, 106, 82, 88, [206, 162, 86], [142, 86, 42], 21);
  bevelBlock(cv, 86, 106, 84, 88, [126, 62, 68], [186, 142, 134], 22);
  bevelBlock(cv, 172, 106, 82, 88, [138, 150, 126], [202, 208, 184], 23);
  cv.fillRect(0, 198, 256, 4, [232, 218, 194]);
  marbleFill(cv, 0, 202, 256, 36, [188, 144, 88], [136, 88, 48], 31);
  cv.fillRect(0, 238, 256, 18, [78, 60, 52]);
  addPlasterGrain(cv, 101, 0.07);
  return cv.data;
}

/** Layer 1: Second Pompeian Style (Architectural illusionism, Boscoreale-inspired). */
export function paintStyle2Architectural(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [156, 54, 42]);
  for (let y = 28; y < 126; y++) {
    const t = (y - 28) / 98;
    cv.fillRect(42, y, 172, 1, [Math.round(126 + 64 * t), Math.round(170 + 38 * t), Math.round(194 + 18 * t)]);
  }
  for (let i = 0; i < 24; i++) {
    const t = i / 24, yTop = Math.round(30 + t * 24), yBot = Math.round(166 - t * 20);
    cv.fillRect(44 + i, yTop, 1, yBot - yTop, [186 - i, 158 - i, 128 - Math.round(i * 0.7)]);
    cv.fillRect(211 - i, yTop, 1, yBot - yTop, [172 - i, 144 - i, 118 - Math.round(i * 0.7)]);
  }
  for (let y = 0; y < 16; y++) {
    const half = Math.round((y / 16) * 54);
    cv.fillRect(128 - half, 42 + y, half * 2, 1, y < 3 ? [178, 84, 52] : [224, 206, 174]);
  }
  cv.fillRect(72, 58, 112, 8, [212, 192, 158]);
  cv.fillRect(76, 66, 104, 52, [96, 114, 118], 0.45);
  for (let i = 0; i < 6; i++) {
    const x = 76 + i * 19;
    cv.fillRect(x, 66, 7, 56, [232, 218, 192]);
    cv.fillRect(x + 5, 66, 2, 56, [164, 148, 124]);
  }
  cv.fillRect(58, 118, 140, 12, [218, 202, 172]);
  cv.fillRect(54, 128, 148, 50, [114, 136, 84]);
  for (const [gx, gy, rx, ry] of [[80, 142, 16, 20], [128, 138, 18, 24], [176, 142, 16, 20]] as const) {
    cv.ellipse(gx, gy, rx, ry, [68, 96, 54]);
    cv.ellipse(gx - 3, gy - 4, rx * 0.65, ry * 0.65, [96, 128, 72]);
    cv.circle(gx + 3, gy - 5, 2.2, [214, 174, 86], 0.85);
    cv.circle(gx - 5, gy + 2, 2.0, [202, 92, 68], 0.8);
  }
  cv.fillRect(0, 24, 42, 154, [158, 50, 38]);
  cv.fillRect(214, 24, 42, 154, [158, 50, 38]);
  cv.strokeRect(4, 34, 30, 134, 2, [218, 178, 102], 0.75);
  cv.strokeRect(222, 34, 30, 134, 2, [218, 178, 102], 0.75);
  cv.fillRect(0, 0, 256, 28, [216, 194, 158]);
  for (let x = 0; x < 256; x += 12) cv.fillRect(x + 2, 4, 7, 10, [152, 132, 106], 0.6);
  cv.fillRect(0, 22, 256, 6, [122, 46, 36]);
  for (const cx of [32, 206]) {
    for (let dx = 0; dx < 18; dx++) {
      const shade = 0.72 + 0.32 * Math.sin((dx / 18) * Math.PI);
      const flute = Math.sin(dx * 1.45) * 14;
      cv.fillRect(cx + dx, 28, 1, 148, [
        Math.min(255, Math.round(194 * shade + flute)),
        Math.min(255, Math.round(86 * shade + flute * 0.5)),
        Math.min(255, Math.round(62 * shade + flute * 0.4)),
      ]);
    }
    cv.fillRect(cx - 4, 24, 26, 8, [228, 196, 126]);
    cv.fillRect(cx - 3, 172, 24, 8, [232, 218, 192]);
  }
  cv.fillRect(0, 178, 256, 8, [224, 208, 178]);
  cv.fillRect(0, 186, 256, 54, [118, 70, 56]);
  bevelBlock(cv, 12, 192, 108, 42, [142, 152, 134], [96, 108, 92], 41);
  bevelBlock(cv, 136, 192, 108, 42, [186, 132, 92], [126, 76, 48], 42);
  cv.fillRect(0, 240, 256, 16, [66, 48, 40]);
  addPlasterGrain(cv, 202, 0.08);
  return cv.data;
}

/** Layer 2: Third Pompeian Style (flat black ground, delicate gold candelabra, CC0 Boscotrecase vignette). */
export function paintStyle3Black(vignetteRgba?: Uint8Array, vw = 0, vh = 0): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [34, 30, 28]);
  cv.fillRect(0, 0, 256, 22, [222, 206, 180]);
  cv.fillRect(0, 22, 256, 4, [158, 50, 38]);
  cv.fillRect(0, 26, 256, 2, [212, 176, 98]);
  for (const cx of [28, 228]) {
    cv.fillRect(cx - 1, 34, 3, 152, [206, 168, 92]);
    for (let y = 52; y <= 164; y += 28) {
      cv.ellipse(cx, y, 7, 3, [214, 176, 102]);
      cv.line(cx - 8, y + 6, cx + 8, y + 6, 1, [148, 166, 114], 0.8);
    }
  }
  cv.strokeRect(48, 36, 160, 146, 2, [196, 158, 86], 0.85);
  cv.strokeRect(54, 42, 148, 134, 1, [166, 58, 44], 0.8);
  if (vignetteRgba && vw > 0 && vh > 0) {
    cv.blit(vignetteRgba, vw, vh, 86, 68, 84, 84);
    cv.strokeRect(84, 66, 88, 88, 2, [206, 170, 98], 0.9);
  } else {
    cv.fillRect(90, 74, 76, 72, [52, 48, 42]);
    cv.strokeRect(88, 72, 80, 76, 2, [206, 170, 98], 0.9);
  }
  cv.fillRect(0, 192, 256, 3, [212, 176, 98]);
  cv.fillRect(0, 195, 256, 47, [82, 34, 28]);
  cv.strokeRect(14, 203, 106, 30, 1, [202, 164, 92], 0.65);
  cv.strokeRect(136, 203, 106, 30, 1, [202, 164, 92], 0.65);
  cv.fillRect(0, 242, 256, 14, [42, 32, 28]);
  addPlasterGrain(cv, 303, 0.06);
  return cv.data;
}

/** Layer 3: Third Pompeian Style (flat cinnabar red ground, ivory/gold ornament, small central picture). */
export function paintStyle3Red(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [154, 46, 34]);
  cv.fillRect(0, 0, 256, 24, [230, 214, 188]);
  cv.fillRect(0, 24, 256, 3, [46, 38, 34]);
  for (const cx of [26, 230]) {
    cv.fillRect(cx - 1, 32, 3, 154, [224, 186, 108]);
    for (let y = 50; y <= 162; y += 28) cv.ellipse(cx, y, 6, 3, [232, 202, 134]);
  }
  for (let x = 52; x <= 204; x += 2) {
    const gy = 52 + Math.round(14 * Math.sin(((x - 52) / 152) * Math.PI));
    cv.circle(x, gy, 2.2, [96, 128, 76], 0.85);
  }
  cv.strokeRect(46, 34, 164, 148, 2, [234, 214, 166], 0.85);
  cv.strokeRect(52, 40, 152, 136, 1, [48, 36, 32], 0.7);
  for (let y = 78; y < 114; y++) {
    const t = (y - 78) / 36;
    cv.fillRect(92, y, 72, 1, [Math.round(168 + 46 * t), Math.round(192 + 24 * t), Math.round(198 + 8 * t)]);
  }
  cv.fillRect(92, 114, 72, 22, [118, 130, 86]);
  cv.fillRect(92, 122, 72, 8, [132, 162, 168], 0.7);
  cv.ellipse(106, 106, 6, 14, [64, 92, 54]);
  cv.ellipse(148, 108, 7, 12, [74, 104, 58]);
  cv.fillRect(118, 94, 18, 24, [224, 206, 176]);
  cv.fillRect(115, 89, 24, 6, [172, 84, 56]);
  cv.fillRect(124, 104, 6, 14, [82, 58, 46]);
  cv.line(100, 124, 156, 122, 2.2, [212, 192, 158]);
  cv.strokeRect(90, 76, 76, 62, 2, [232, 212, 164]);
  cv.strokeRect(86, 72, 84, 70, 1, [48, 36, 32], 0.8);
  cv.fillRect(0, 190, 256, 4, [234, 218, 184]);
  cv.fillRect(0, 194, 256, 48, [46, 36, 34]);
  cv.strokeRect(16, 202, 104, 32, 1, [202, 162, 88], 0.7);
  cv.strokeRect(136, 202, 104, 32, 1, [202, 162, 88], 0.7);
  cv.fillRect(0, 242, 256, 14, [34, 26, 24]);
  addPlasterGrain(cv, 304, 0.07);
  return cv.data;
}

/** Layer 4: Fourth Pompeian Style (rich red & golden ochre panels with fantastic architectural bays). */
export function paintStyle4RedYellow(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [230, 216, 192]);
  cv.fillRect(0, 0, 256, 44, [232, 218, 192]);
  cv.fillRect(0, 38, 256, 4, [156, 48, 34]);
  for (const px of [64, 192]) {
    cv.line(px - 32, 34, px, 10, 2, [184, 128, 62]);
    cv.line(px + 32, 34, px, 10, 2, [184, 128, 62]);
    cv.fillRect(px - 22, 18, 44, 18, [168, 188, 192], 0.55);
  }
  cv.fillRect(6, 46, 98, 138, [156, 46, 34]);
  cv.strokeRect(12, 52, 86, 126, 2, [232, 202, 132], 0.9);
  cv.fillRect(152, 46, 98, 138, [206, 146, 58]);
  cv.strokeRect(158, 52, 86, 126, 2, [152, 44, 34], 0.9);
  for (let y = 58; y < 174; y += 8) {
    cv.fillRect(16, y, 2, 3, [240, 224, 182], 0.8);
    cv.fillRect(92, y, 2, 3, [240, 224, 182], 0.8);
    cv.fillRect(162, y, 2, 3, [242, 228, 196], 0.8);
    cv.fillRect(238, y, 2, 3, [242, 228, 196], 0.8);
  }
  cv.ellipse(55, 114, 18, 22, [218, 178, 116], 0.9);
  cv.ellipse(55, 114, 14, 18, [122, 56, 44], 0.85);
  cv.ellipse(201, 114, 18, 22, [156, 48, 36], 0.9);
  cv.ellipse(201, 114, 14, 18, [224, 196, 146], 0.85);
  cv.fillRect(108, 46, 40, 138, [226, 214, 192]);
  cv.fillRect(114, 52, 28, 126, [172, 192, 196], 0.5);
  for (const cx of [112, 142]) cv.fillRect(cx, 48, 4, 134, [196, 136, 72]);
  cv.line(110, 68, 146, 68, 2, [156, 52, 38]);
  cv.line(110, 126, 146, 126, 2, [156, 52, 38]);
  cv.fillRect(0, 186, 256, 5, [236, 222, 194]);
  cv.fillRect(0, 191, 256, 51, [74, 34, 30]);
  cv.strokeRect(10, 198, 90, 36, 2, [202, 152, 74], 0.75);
  cv.strokeRect(156, 198, 90, 36, 2, [202, 152, 74], 0.75);
  cv.fillRect(0, 242, 256, 14, [42, 30, 28]);
  addPlasterGrain(cv, 404, 0.07);
  return cv.data;
}

/** Layer 5: Fourth Pompeian Style (luminous yellow ochre & ivory white triclinium panels). */
export function paintStyle4YellowWhite(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [236, 226, 206]);
  cv.fillRect(0, 0, 256, 38, [238, 228, 208]);
  cv.fillRect(0, 36, 256, 4, [186, 126, 52]);
  cv.fillRect(8, 44, 62, 140, [238, 228, 206]);
  cv.strokeRect(12, 48, 54, 132, 2, [156, 48, 34], 0.85);
  cv.fillRect(78, 44, 100, 140, [214, 156, 64]);
  cv.strokeRect(84, 50, 88, 128, 2, [154, 46, 34], 0.9);
  cv.strokeRect(90, 56, 76, 116, 1, [242, 232, 204], 0.85);
  cv.fillRect(186, 44, 62, 140, [238, 228, 206]);
  cv.strokeRect(190, 48, 54, 132, 2, [156, 48, 34], 0.85);
  cv.fillRect(108, 86, 40, 54, [224, 212, 188]);
  cv.strokeRect(106, 84, 44, 58, 2, [132, 42, 32]);
  cv.ellipse(128, 112, 11, 18, [164, 72, 48], 0.85);
  cv.circle(128, 96, 5, [228, 192, 156]);
  for (const [x0, x1] of [[16, 62], [194, 240]] as const) {
    for (let x = x0; x <= x1; x += 2) {
      const y = 66 + Math.round(10 * Math.sin(((x - x0) / (x1 - x0)) * Math.PI));
      cv.circle(x, y, 2, [98, 126, 74], 0.85);
    }
  }
  cv.fillRect(0, 186, 256, 4, [240, 228, 202]);
  cv.fillRect(0, 190, 256, 52, [146, 48, 36]);
  cv.strokeRect(14, 198, 228, 36, 1, [228, 186, 106], 0.75);
  cv.fillRect(0, 242, 256, 14, [62, 38, 32]);
  addPlasterGrain(cv, 405, 0.06);
  return cv.data;
}

/** Layer 8: Neutral Pompeian lime plaster with red-ochre lower dado (streets, shops, Lupanar). */
export function paintNeutralPlasterDado(): Uint8Array {
  const cv = new Canvas(ATLAS_SIZE, [224, 210, 184]);
  cv.fillRect(0, 160, 256, 3, [196, 152, 82]);
  cv.fillRect(0, 163, 256, 3, [238, 228, 208]);
  cv.fillRect(0, 166, 256, 76, [152, 62, 46]);
  cv.fillRect(0, 242, 256, 14, [96, 74, 62]);
  addPlasterGrain(cv, 808, 0.09);
  return cv.data;
}
