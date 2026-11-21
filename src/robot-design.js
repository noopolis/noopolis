const enamel = [
  ["#fff5d9", "#ded8c4", "#a39f8d", "#666d65"],
  ["#e2f2f1", "#b6ced1", "#829d9f", "#556b6d"],
  ["#edf1d1", "#c2cbb1", "#929e80", "#5f7061"],
  ["#f9e2a8", "#d8bd81", "#a48b60", "#756c56"],
];
const shapes = [
  {
    shell:
      "M21 103C16 71 39 48 73 42C97 37 129 39 150 49C173 60 184 83 178 112L173 132Q169 151 145 158Q110 170 69 161Q43 157 31 143Q24 131 21 103Z",
    bezel: "M32 98Q30 76 51 70Q95 58 147 69Q166 73 167 94L165 117Q164 137 143 143Q101 154 58 143Q35 137 33 119Z",
    glass: "M37 97Q35 80 53 75Q98 63 145 74Q163 78 162 95L160 115Q159 132 142 138Q101 149 60 138Q41 133 39 117Z",
    brow: "M32 76Q49 46 88 45Q118 41 143 49",
  },
  {
    shell:
      "M24 78Q23 59 41 54L129 47Q156 46 168 53Q178 58 178 73L176 132Q176 150 159 154L59 165Q39 166 31 157Q24 152 24 142Z",
    bezel: "M33 84Q32 69 47 66L146 59Q164 59 168 71L167 125Q167 140 153 143L55 153Q37 153 35 140Z",
    glass: "M39 85Q38 75 50 72L145 65Q158 64 162 75L160 124Q159 135 149 137L57 146Q43 147 41 135Z",
    brow: "M29 76Q28 61 45 58L128 52Q151 49 160 54",
  },
  {
    shell:
      "M25 90Q27 65 48 54Q66 44 102 45Q139 45 159 59Q177 72 176 97L172 121Q168 144 149 153Q127 164 102 165Q71 163 48 150Q30 141 27 121Z",
    brow: "M31 84Q40 57 72 53Q111 43 139 56",
  },
];
export function robotHardware(id) {
  let hash = 2166136261;
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  const bits = (hash ^ (hash >>> 16)) >>> 0;
  return {
    head: bits % 3,
    finish: (bits >>> 4) % enamel.length,
    aerial: (bits >>> 9) % 4,
    ears: (bits >>> 12) % 3,
    eye: (bits >>> 5) % 3,
    mouth: (bits >>> 3) % 3,
    tilt: ((((bits >>> 20) % 7) - 3) * Math.PI) / 180,
    stance: ((bits >>> 24) % 3) - 1,
  };
}

const cache = new Map();
function shape(c, outline, fill, line, width = 1) {
  let path = cache.get(outline);
  if (!path) {
    path = new Path2D(outline);
    cache.set(outline, path);
  }
  if (fill) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke(path);
  }
}
function oval(c, x, y, w, h, fill, line, width = 1) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke();
  }
}
function box(c, x, y, w, h, r, fill, line, width = 1) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke();
  }
}
function gradient(c, x, y, xx, yy, stops) {
  const g = c.createLinearGradient(x, y, xx, yy);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}
function screw(c, x, y) {
  oval(c, x, y, 2.2, 2.2, "#596263", "#e6e1c9", 0.7);
  c.beginPath();
  c.moveTo(x - 0.9, y + 0.8);
  c.lineTo(x + 0.9, y - 0.8);
  c.lineWidth = 0.75;
  c.strokeStyle = "#2f3939";
  c.stroke();
}
function shoulders(c, tone) {
  const rubber = gradient(c, 75, 148, 124, 174, [
    [0, "#8e9b96"],
    [0.3, "#364345"],
    [0.65, "#202c2e"],
    [1, "#55605b"],
  ]);
  box(c, 81, 144, 38, 34, 8, rubber, "#172124", 2);
  for (let y = 151; y < 174; y += 5) box(c, 82, y, 36, 2, 1, "#162426");
  shape(
    c,
    "M35 205Q37 187 55 179L78 169Q100 178 123 169L145 179Q167 188 170 205Z",
    gradient(c, 61, 172, 140, 211, [
      [0, tone[1]],
      [0.45, tone[2]],
      [1, tone[3]],
    ]),
    "#273436",
    2,
  );
  shape(c, "M58 181Q78 188 99 188Q123 188 142 180M53 187L49 199M147 186L152 200", null, "#596765", 1.6);
  box(c, 92, 187, 17, 5, 2, "#314340");
  box(c, 94, 188, 4, 2.25, 1, "#afd6c7");
}
function antenna(c, which, tone) {
  if (which === 3) {
    shape(c, "M129 51L135 35Q137 28 143 32L145 48Z", tone[2], "#38484a", 2);
    box(c, 138, 33, 4, 7, 2, "#d4e2cc");
    return;
  }
  const left = which === 1;
  const x = left ? 62 : which === 0 ? 122 : 102,
    tipX = left ? 48 : which === 0 ? 137 : 104,
    tipY = which === 2 ? 19 : 24;
  c.beginPath();
  c.moveTo(x, 53);
  c.lineTo(tipX, tipY);
  c.strokeStyle = "#233539";
  c.lineWidth = 6;
  c.stroke();
  c.strokeStyle = "#c9cfb9";
  c.lineWidth = 2;
  c.stroke();
  oval(c, tipX, tipY, which === 2 ? 7 : 5, 5, "#354444", "#99a59c", 1.4);
  oval(c, tipX - 0.6, tipY - 1, which === 2 ? 4.4 : 2.7, 2.2, "#c1ebcd");
  box(c, x - 7, 43, 14, 7, 3, tone[2], "#485452", 1.2);
}
function ears(c, which, tone) {
  for (const side of [-1, 1]) {
    c.save();
    c.translate(side === -1 ? 23 : 177, 104);
    c.scale(side, 1);
    box(c, -5, -15, 11, 32, 4, "#243236", "#172125", 2);
    if (which === 0) {
      box(c, 1, -19, 10, 36, 5, tone[2], "#455352", 1.7);
      box(c, 6, -13, 2.5, 23, 1, "#7a8780");
    } else if (which === 1) {
      oval(c, 1, 0, 10, 21, tone[2], "#415050", 2);
      oval(c, 4, 0, 4.1, 13, "#364546");
      oval(c, 5, -3, 1, 5, "#b4c7bc");
    } else {
      shape(c, "M-2 -18L10 -26Q13 -27 13 -20L9 16L0 21Z", tone[1], "#405051", 2);
      shape(c, "M5 -11L9 -14M4 -4L8 -7M4 3L7 0", null, tone[3], 1.3);
    }
    c.restore();
  }
}

function optic(c, x, y, kind, look) {
  c.save();
  c.translate(x + look.x * 3.6, y + look.y * 2.7);
  const w = [9.5, 8.6, 12.5][kind],
    h = [14.5, 15.5, 10.7][kind];
  const bright = gradient(c, -w, -h, w, h, [
    [0, "#f0fff3"],
    [0.48, "#c2f5df"],
    [1, "#73beaf"],
  ]);
  c.shadowColor = "#83e9c8";
  c.shadowBlur = 4.5;
  if (kind === 1) box(c, -w, -h, w * 2, h * 2, 7, bright);
  else oval(c, 0, 0, w, h, bright);
  c.shadowBlur = 0;
  oval(c, look.x * 1.7, 1 + look.y * 1.2, w * 0.38, h * 0.46, "#235052");
  oval(c, -2.6 + look.x, -3.2 + look.y, 1.9, 2.2, "#f3fff4");
  c.restore();
}
const mouths = [
  "M-11 -2Q0 5 11 -3Q6 6 0 6Q-7 6 -11 -2Z",
  "M-8 -1Q0 -3 8 -2L8 1Q0 3 -8 2Z",
  "M-10 0Q-3 2 2 0L10 -4Q7 4 0 4Q-6 4 -10 0Z",
];
function mouth(c, y, onGlass, variant) {
  c.save();
  c.translate(100, y);
  if (!onGlass) {
    c.translate(0, 1.6);
    shape(c, mouths[variant], "#e6e4cc");
    c.translate(0, -1.6);
  }
  shape(c, mouths[variant], onGlass ? "#a3d6c1" : "#435752");
  c.restore();
}
function visor(c, form, h, look) {
  shape(
    c,
    form.bezel,
    gradient(c, 67, 61, 119, 149, [
      [0, "#515e5a"],
      [0.43, "#293535"],
      [1, "#a8aea0"],
    ]),
    "#647068",
    1,
  );
  const glass = gradient(c, 59, 65, 134, 145, [
    [0, "#485754"],
    [0.24, "#243b3b"],
    [0.61, "#152c30"],
    [1, "#243639"],
  ]);
  shape(c, form.glass, glass, "#263235", 1.8);
  c.save();
  c.clip(cache.get(form.glass));
  shape(c, "M20 61L99 57L52 149L30 151Z", "rgba(237,255,237,.055)");
  shape(c, "M111 54L121 54L77 149L66 150Z", "rgba(237,255,237,.033)");
  c.restore();
  const boxHead = h.head === 1;
  const spacing = [29, 25, 32][h.eye];
  optic(c, 100 - spacing, boxHead ? 100 : 101, h.eye, look);
  optic(c, 100 + spacing, boxHead ? 95 : 101, h.eye, look);
  mouth(c, boxHead ? 125 : 127, true, h.mouth);
}
function twinLenses(c, h, tone, look) {
  shape(
    c,
    "M47 88Q52 69 71 68Q96 67 101 78Q111 67 130 69Q152 70 157 87L155 105Q148 125 130 126Q112 126 102 116Q92 126 72 125Q52 124 46 108Z",
    "#4f5e58",
    "#42534f",
    1.8,
  );
  for (const x of [71, 130]) {
    const y = 97;
    oval(
      c,
      x,
      y,
      25,
      26,
      gradient(c, x - 16, 71, x + 17, 122, [
        [0, tone[0]],
        [0.34, tone[1]],
        [0.55, "#727f77"],
        [1, tone[2]],
      ]),
      "#53615d",
      1.8,
    );
    oval(
      c,
      x,
      y,
      20,
      21,
      gradient(c, x - 6, 80, x + 11, 114, [
        [0, "#486368"],
        [0.45, "#183639"],
        [1, "#304747"],
      ]),
      "#263b3e",
      2,
    );
    oval(c, x, y, 17.6, 18.2, null, "#718f85", 0.8);
    optic(c, x, y, h.eye, look);
  }
  mouth(c, 139, false, h.mouth);
}

export function drawRobot(c, h, look = { x: 0, y: 0 }) {
  const { width, height } = c.canvas;
  c.setTransform(width / 200, 0, 0, height / 200, 0, 0);
  c.clearRect(0, 0, 200, 200);
  c.lineCap = "round";
  c.lineJoin = "round";
  const tone = enamel[h.finish],
    form = shapes[h.head];
  shoulders(c, tone);
  c.save();
  c.translate(100 + h.stance * 1.4, 106);
  c.rotate(h.tilt);
  c.translate(-100, -106);
  antenna(c, h.aerial, tone);
  ears(c, h.ears, tone);
  shape(
    c,
    form.shell,
    gradient(c, 52, 48, 140, 160, [
      [0, tone[0]],
      [0.32, tone[1]],
      [0.66, tone[1]],
      [1, tone[2]],
    ]),
    "#334143",
    2.5,
  );
  shape(c, form.brow, null, "rgba(255,255,237,.72)", 2.5);
  if (h.head === 2) twinLenses(c, h, tone, look);
  else visor(c, form, h, look);
  screw(c, 40, h.head === 1 ? 151 : 134);
  screw(c, 157, h.head === 1 ? 145 : 134);
  c.save();
  c.translate(114, h.head === 1 ? 151 : 154);
  c.rotate(-0.07);
  for (let i = 0; i < 3; i++) box(c, i * 4, -1.2, 2, 3, 1, "#67736b");
  c.restore();
  c.restore();
}
