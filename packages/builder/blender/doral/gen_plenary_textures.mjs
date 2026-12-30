// Generates crisp vector-rendered PNG textures (nameplates, curved G20 backdrop waves, embossed column logo, national flags)
// for the Blender G20 Plenary Hall (Legends Ballroom) matched to the TV pictures.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const pnpmDir = path.resolve(import.meta.dirname, "../../../../node_modules/.pnpm");
const sharpEntry = readdirSync(pnpmDir).find((n) => n.startsWith("sharp@"));
const sharp = createRequire(import.meta.url)(path.join(pnpmDir, sharpEntry, "node_modules/sharp"));

const OUT = `${process.env.DORAL_SOURCES ?? ""}/blender/plenary-tex`;
mkdirSync(OUT, { recursive: true });

// 1. Royal-blue G20 nameplate atlas (4 columns x 10 rows = 40 seats, each cell 512x160 -> 2048x1600)
const COUNTRIES = [
  "UNITED STATES", "CHINA", "UNITED KINGDOM", "TURKIYE",
  "AFRICAN UNION", "ARGENTINA", "AUSTRALIA", "BRAZIL",
  "CANADA", "EUROPEAN UNION", "FRANCE", "GERMANY",
  "INDIA", "INDONESIA", "ITALY", "JAPAN",
  "MEXICO", "RUSSIA", "SAUDI ARABIA", "SOUTH KOREA",
  "ARMENIA", "AZERBAIJAN", "EGYPT", "FINLAND",
  "IRELAND", "KAZAKHSTAN", "KENYA", "NETHERLANDS",
  "NIGERIA", "NORWAY", "POLAND", "QATAR",
  "SINGAPORE", "SPAIN", "SWITZERLAND", "UAE",
  "UZBEKISTAN", "VIETNAM", "UNITED NATIONS", "WORLD BANK",
];

function esc(s) {
  return s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

async function buildNameplatesAtlas() {
  const cols = 4, rows = 10, cw = 512, ch = 160;
  const W = cols * cw, H = rows * ch;
  const cells = [];
  for (let i = 0; i < 40; i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const x = col * cw, y = row * ch;
    const label = esc(COUNTRIES[i] ?? "DELEGATE");
    const fontSize = label.length > 13 ? 29 : 34;
    cells.push(`
      <g transform="translate(${x},${y})">
        <rect x="0" y="0" width="${cw}" height="${ch}" fill="url(#plateBlue)"/>
        <!-- Bright crisp white/silver top hairline & upper/lower crisp white rules matching the main TV view -->
        <rect x="0" y="0" width="${cw}" height="6" fill="#eef5ff" opacity="0.96"/>
        <line x1="12" y1="22" x2="${cw - 12}" y2="22" stroke="#f4f8ff" stroke-width="2.8" opacity="0.94"/>
        <line x1="12" y1="${ch - 26}" x2="${cw - 12}" y2="${ch - 26}" stroke="#d8e6fb" stroke-width="2.2" opacity="0.86"/>
        <rect x="0" y="${ch - 14}" width="${cw}" height="14" fill="#123478"/>
        <!-- Stylized white G20 emblem on left -->
        <g transform="translate(24,84)">
          <circle cx="14" cy="-6" r="14" fill="none" stroke="#ffffff" stroke-width="3.6"/>
          <path d="M14,-6 L26,-6 M6,4 Q16,10 26,4" fill="none" stroke="#ffffff" stroke-width="2.8"/>
          <text x="33" y="4" font-family="Georgia, Times New Roman, serif" font-size="28" font-weight="700" fill="#ffffff" letter-spacing="0.5">20</text>
          <path d="M-2,12 Q30,19 66,10" fill="none" stroke="#e44242" stroke-width="3.0" opacity="0.96"/>
        </g>
        <text x="${cw * 0.58}" y="93" text-anchor="middle" font-family="Georgia, Times New Roman, serif" font-size="${fontSize + 2}" font-weight="700" fill="#ffffff" letter-spacing="2.2">${label}</text>
      </g>
    `);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <linearGradient id="plateBlue" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#14409e"/>
        <stop offset="50%" stop-color="#0d2e78"/>
        <stop offset="100%" stop-color="#081e54"/>
      </linearGradient>
    </defs>
    ${cells.join("\n")}
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "nameplates-atlas.png"));
  console.log("WROTE nameplates-atlas.png");
}

// 2. Curved stage wall backdrop (4096x2400 for 8.20 x 4.80 m): pale ground, two swept bands and two thin lines.
//    Edges are [cm from the left end, metres above the floor], measured on the TV picture laid flat on the wall.
//    The raised G20 sign, letters and stars are geometry.
const STAGE = { w: 4096, h: 2400, widthCm: 820, heightM: 4.8 };
const STAGE_BANDS = [
  {
    top: [[0, 3.3], [90, 3.04], [180, 2.8], [275, 2.6], [345, 2.44], [415, 2.32], [485, 2.27], [555, 2.31], [625, 2.42], [695, 2.64], [765, 2.98], [820, 3.4]],
    bottom: [[0, 3.18], [90, 2.9], [180, 2.65], [275, 2.43], [345, 2.26], [415, 2.13], [485, 2.055], [555, 2.07], [625, 2.16], [695, 2.33], [765, 2.61], [820, 2.92]],
  },
  {
    top: [[0, 2.96], [90, 2.7], [180, 2.45], [275, 2.21], [345, 2.03], [415, 1.87], [485, 1.77], [555, 1.73], [625, 1.74], [695, 1.86], [765, 2.07], [820, 2.29]],
    bottom: [[0, 2.92], [90, 2.62], [180, 2.31], [275, 1.98], [345, 1.72], [415, 1.45], [485, 1.18], [555, 1.0], [625, 0.94], [695, 0.94], [765, 1.07], [820, 1.24]],
  },
];

/** Smooth curve through the measured points, as an SVG point list. */
function smoothEdge(points, reverse = false) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      const h = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2];
      const dx = c[0] - b[0];
      const m1 = ((c[1] - a[1]) / (c[0] - a[0])) * dx;
      const m2 = ((d[1] - b[1]) / (d[0] - b[0])) * dx;
      out.push([b[0] + dx * t, h[0] * b[1] + h[1] * m1 + h[2] * c[1] + h[3] * m2]);
    }
  }
  out.push(points.at(-1));
  if (reverse) out.reverse();
  return out.map(([cm, z]) => `${((cm / STAGE.widthCm) * STAGE.w).toFixed(1)},${((1 - z / STAGE.heightM) * STAGE.h).toFixed(1)}`).join(" ");
}

async function buildStageBackdrop() {
  const { w: W, h: H, heightM } = STAGE;
  const bands = STAGE_BANDS.map((b, i) => `<polygon points="${smoothEdge(b.top)} ${smoothEdge(b.bottom, true)}" fill="url(#band${i})"/>`);
  const lines = [0.82, 0.7].map((z) => `<rect x="0" y="${(1 - (z + 0.013) / heightM) * H}" width="${W}" height="${(0.026 / heightM) * H}" fill="#bbb0bd"/>`);
  // The lit letters leave a pale glow on the wall and a blurred shade above themselves
  const at = (z) => ((1 - z / heightM) * H).toFixed(1);
  const word = (z, fill, blur, opacity) => `<text x="${(4.591 / 8.2) * W}" y="${at(z)}" text-anchor="middle" dx="8" letter-spacing="17" font-family="Helvetica, Arial, sans-serif" font-weight="600" font-size="${(0.305 / heightM) * H}" fill="${fill}" stroke="${fill}" stroke-width="${blur}" filter="url(#soft${blur})" opacity="${opacity}">MIAMI 2026</text>`;
  const letterLight = [word(2.61, "#fff4f2", 26, 0.8), word(2.685, "#a98078", 12, 0.6)];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      ${[12, 26].map((b) => `<filter id="soft${b}" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="${b}"/></filter>`).join("")}
      <linearGradient id="ivory" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ecb8ad"/>
        <stop offset="58%" stop-color="#eebbb1"/>
        <stop offset="80%" stop-color="#f4ccc9"/>
        <stop offset="100%" stop-color="#f8dddd"/>
      </linearGradient>
      <linearGradient id="band0" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#c2a8b0"/>
        <stop offset="60%" stop-color="#c0a7ae"/>
        <stop offset="100%" stop-color="#b59ca4"/>
      </linearGradient>
      <linearGradient id="band1" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#bda5ae"/>
        <stop offset="100%" stop-color="#d0bec9"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#ivory)"/>
    ${bands.join("\n")}
    ${lines.join("\n")}
    ${letterLight.join("\n")}
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "stage-backdrop.png"));
  console.log("WROTE stage-backdrop.png");
}

// 3. Painted face of the two columns: plain warm ground, the sign and the grooves are geometry
async function buildColumnTexture() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="1024">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#cc9e91"/><stop offset="100%" stop-color="#c79a8d"/></linearGradient></defs>
    <rect width="256" height="1024" fill="url(#g)"/>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "column-g20.png"));
  console.log("WROTE column-g20.png");
}

// 3b. Hall screens: the summit sign in colour on its violet-blue ground
async function buildScreen() {
  const logo = JSON.parse(readFileSync(path.join(import.meta.dirname, "g20-logo.json"), "utf8"));
  const d = (ring, close = true) => `M${ring.map((p) => p.join(",")).join("L")}${close ? "Z" : ""}`;
  const [cx, cy] = logo.ringText.center, [rx, ry] = logo.ringText.radius, [a0, a1] = logo.ringText.angles;
  const at = (deg) => `${cx + rx * 0.93 * Math.cos((deg * Math.PI) / 180)},${cy + ry * 0.93 * Math.sin((deg * Math.PI) / 180)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3c3c7c"/><stop offset="100%" stop-color="#2a2a63"/></linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0%" stop-color="#f3dc8e"/><stop offset="45%" stop-color="#c99a3c"/><stop offset="70%" stop-color="#f8eab4"/><stop offset="100%" stop-color="#b98831"/></linearGradient>
      <path id="arc" d="M${at(a0)} A${rx * 0.93},${ry * 0.93} 0 0 1 ${at(a1)}"/>
    </defs>
    <rect width="1600" height="900" fill="url(#bg)"/>
    <path d="M0,0L330,0L80,900L0,900Z M900,0L1180,0L820,900L560,900Z M1600,250L1600,900L1330,900Z" fill="#1f1f5c" opacity="0.45"/>
    <g transform="translate(290,150) scale(0.85)">
      ${logo.gold.map((r) => `<path d="${d(r)}" fill="url(#gold)"/>`).join("")}
      <path d="${logo.goldRing.map((r) => d(r)).join("")}" fill="url(#gold)" fill-rule="evenodd"/>
      ${logo.red.map((r) => `<path d="${d(r)}" fill="#cf1f58"/>`).join("")}
      ${logo.lines.map((r) => `<path d="${d(r, false)}" fill="none" stroke="#7a5a1c" stroke-width="5"/>`).join("")}
      ${logo.stars.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="#2a2a4c"/>`).join("")}
      <text font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="700" fill="#4c3a14" letter-spacing="7"><textPath href="#arc">${logo.ringText.text}</textPath></text>
    </g>
    <text x="800" y="735" text-anchor="middle" font-family="Avenir Next, Helvetica, Arial, sans-serif" font-size="82" font-weight="600" fill="#cfe2f6" letter-spacing="17">MIAMI 2026</text>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "summit-screen.png"));
  console.log("WROTE summit-screen.png");
}

// 3c. Ballroom carpet (repeats every 2.4 m): soft slate and taupe clouds in cut pile, no figure
async function buildCarpet() {
  const S = 1024;
  const hash = (x, y, k) => {
    const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const noise = (u, v, n, k) => {
    const x = u * n, y = v * n, x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = (x - x0) ** 2 * (3 - 2 * (x - x0)), fy = (y - y0) ** 2 * (3 - 2 * (y - y0));
    const c = (i, j) => hash((x0 + i) % n, (y0 + j) % n, k);
    return (c(0, 0) * (1 - fx) + c(1, 0) * fx) * (1 - fy) + (c(0, 1) * (1 - fx) + c(1, 1) * fx) * fy;
  };
  const dark = [52, 58, 74], light = [118, 112, 110];
  const px = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const cloud = 0.5 * noise(u, v, 6, 1) + 0.3 * noise(u, v, 14, 2) + 0.2 * noise(u, v, 40, 3);
      const t = Math.min(1, Math.max(0, (cloud - 0.36) * 3.1)) * 0.75;
      const pile = 0.84 + 0.32 * noise(u, v, 256, 4);
      for (let c = 0; c < 3; c++) px[(y * S + x) * 3 + c] = Math.min(255, (dark[c] + (light[c] - dark[c]) * t) * pile);
    }
  }
  await sharp(px, { raw: { width: S, height: S, channels: 3 } }).png().toFile(path.join(OUT, "ballroom-carpet.png"));
  console.log("WROTE ballroom-carpet.png");
}

// 4. National flags, 3:2 (768x512), hoist on the left
const tri = (a, b, c) => `<path d="M0,0H256V512H0Z" fill="${a}"/><path d="M256,0H512V512H256Z" fill="${b}"/><path d="M512,0H768V512H512Z" fill="${c}"/>`;
const rows = (a, b, c) => `<path d="M0,0H768V171H0Z" fill="${a}"/><path d="M0,171H768V341H0Z" fill="${b}"/><path d="M0,341H768V512H0Z" fill="${c}"/>`;
const star = (cx, cy, r, fill, turn = 0) => {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + turn + (i * Math.PI) / 5, q = i % 2 ? r * 0.382 : r;
    return `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(" ")}" fill="${fill}"/>`;
};
const bars = (cx, cy, deg, broken) => `<g transform="translate(${cx},${cy}) rotate(${deg})" fill="#121212">${[-30, 0, 30].map((y, i) =>
  broken[i] ? `<rect x="-52" y="${y - 9}" width="48" height="18"/><rect x="4" y="${y - 9}" width="48" height="18"/>` : `<rect x="-52" y="${y - 9}" width="104" height="18"/>`).join("")}</g>`;
const WHITE = "#f7f5f2";
const FLAG_SVGS = {
  kr: `<rect width="768" height="512" fill="${WHITE}"/>
       <g transform="translate(384,256) rotate(33.7)"><circle r="128" fill="#0b3a86"/><path d="M-128,0A128,128 0 0 1 128,0A64,64 0 0 0 0,0A64,64 0 0 1 -128,0Z" fill="#cd1f33"/></g>
       ${bars(170, 113, -56.3, [0, 0, 0])}${bars(598, 113, 56.3, [1, 0, 1])}${bars(170, 399, 56.3, [0, 1, 0])}${bars(598, 399, -56.3, [1, 1, 1])}`,
  mx: `${tri("#006847", WHITE, "#ce1126")}<g transform="translate(384,256)">
       <path d="M-66,34Q0,100 66,34" fill="none" stroke="#2c7a3f" stroke-width="13"/><path d="M-34,62H34" stroke="#4aa0b8" stroke-width="9"/>
       <path d="M-14,58C-24,30 4,34 0,12C10,34 26,34 16,58Z" fill="#3f8b3c"/>
       <path d="M-58,-30C-34,-66 4,-62 20,-40C36,-34 44,-18 36,-4C24,22 -8,30 -34,14C-20,8 -20,0 -30,-6C-44,-6 -56,-14 -58,-30Z" fill="#7a4a21"/>
       <path d="M-46,-26C-28,-46 0,-40 10,-22M-34,-10C-18,-24 2,-18 12,-4" fill="none" stroke="#4a2a10" stroke-width="7"/>
       <circle cx="24" cy="-44" r="15" fill="#5c3514"/><path d="M36,-48L52,-40L36,-34Z" fill="#d8a224"/></g>`,
  nl: rows("#ae1c28", WHITE, "#21468b"),
  it: tri("#009246", WHITE, "#ce2b37"),
  ie: tri("#169b62", WHITE, "#ff883e"),
  jp: `<rect width="768" height="512" fill="${WHITE}"/><circle cx="384" cy="256" r="154" fill="#bc002d"/>`,
  kz: `<rect width="768" height="512" fill="#1fa9bd"/><circle cx="410" cy="215" r="82" fill="#f5cf2e"/>
       ${Array.from({ length: 32 }, (_, i) => `<path d="M-7,-92L0,-132L7,-92Z" transform="translate(410,215) rotate(${i * 11.25})" fill="#f5cf2e"/>`).join("")}
       <path d="M250,300Q330,400 410,350Q490,400 570,300Q500,372 410,392Q320,372 250,300Z" fill="#f5cf2e"/>
       <path d="M40,20Q70,60 40,100T40,180T40,260T40,340T40,420T40,500" fill="none" stroke="#f5cf2e" stroke-width="16"/>`,
  ke: `${rows("#141414", "#bb1f2b", "#00642f")}<path d="M0,155H768V178H0ZM0,334H768V357H0Z" fill="${WHITE}"/>
       <path d="M300,90L480,430M468,90L288,430" stroke="${WHITE}" stroke-width="10"/>
       <path d="M384,76C456,150 456,362 384,436C312,362 312,150 384,76Z" fill="#bb1f2b"/><path d="M330,170Q352,256 330,342Q306,256 330,170ZM438,170Q462,256 438,342Q416,256 438,170Z" fill="#141414"/>
       <ellipse cx="384" cy="256" rx="17" ry="34" fill="${WHITE}"/><path d="M384,84L392,196H376ZM384,428L392,316H376Z" fill="${WHITE}"/>`,
  id: `<rect width="768" height="512" fill="${WHITE}"/><rect width="768" height="256" fill="#ce1126"/>`,
  ng: tri("#008751", WHITE, "#008751"),
  no: `<rect width="768" height="512" fill="#ba0c2f"/><path d="M210,0H338V512H210ZM0,192H768V320H0Z" fill="${WHITE}"/><path d="M242,0H306V512H242ZM0,224H768V288H0Z" fill="#00205b"/>`,
  pl: `<rect width="768" height="512" fill="#dc143c"/><rect width="768" height="256" fill="${WHITE}"/>`,
  qa: `<rect width="768" height="512" fill="#8a1538"/><path d="M0,0H230${Array.from({ length: 9 }, (_, i) => `L300,${((i + 0.5) * 512) / 9}L230,${((i + 1) * 512) / 9}`).join("")}H0Z" fill="${WHITE}"/>`,
  sg: `<rect width="768" height="512" fill="${WHITE}"/><rect width="768" height="256" fill="#ef3340"/><circle cx="150" cy="128" r="90" fill="${WHITE}"/><circle cx="186" cy="128" r="90" fill="#ef3340"/>
       ${Array.from({ length: 5 }, (_, i) => star(214 + 46 * Math.sin((i * Math.PI * 2) / 5), 128 - 46 * Math.cos((i * Math.PI * 2) / 5), 19, WHITE)).join("")}`,
  es: `<rect width="768" height="512" fill="#aa151b"/><rect y="128" width="768" height="256" fill="#f1bf00"/><rect x="190" y="196" width="76" height="104" rx="22" fill="#ad1519"/><path d="M172,190H184V306H172ZM272,190H284V306H272Z" fill="#c8b1a0"/>`,
  ch: `<rect width="768" height="512" fill="#da291c"/><path d="M336,106H432V208H534V304H432V406H336V304H234V208H336Z" fill="${WHITE}"/>`,
  fi: `<rect width="768" height="512" fill="${WHITE}"/><path d="M210,0H350V512H210ZM0,186H768V326H0Z" fill="#002f6c"/>`,
  fr: tri("#002395", WHITE, "#ed2939"),
  de: rows("#141414", "#dd0000", "#ffce00"),
  br: `<rect width="768" height="512" fill="#009c3b"/><polygon points="384,44 704,256 384,468 64,256" fill="#ffdf00"/><circle cx="384" cy="256" r="118" fill="#002776"/><path d="M270,226Q390,206 498,290" fill="none" stroke="${WHITE}" stroke-width="18"/>`,
  in: `${rows("#ff9933", WHITE, "#138808")}<circle cx="384" cy="256" r="68" fill="none" stroke="#000080" stroke-width="9"/>
       ${Array.from({ length: 24 }, (_, i) => `<path d="M0,0V-66" transform="translate(384,256) rotate(${i * 15})" stroke="#000080" stroke-width="3"/>`).join("")}`,
  us: `<rect width="768" height="512" fill="${WHITE}"/>${Array.from({ length: 7 }, (_, i) => `<rect y="${(i * 1024) / 13}" width="768" height="39.4" fill="#b22234"/>`).join("")}<rect width="307" height="276" fill="#2b386b"/>
       ${Array.from({ length: 50 }, (_, i) => { const r = Math.floor(i / 11) * 2 + (i % 11 > 5 ? 1 : 0), c = i % 11 > 5 ? i % 11 - 6 : i % 11; return star(26 + c * 51 + (r % 2 ? 25.5 : 0), 28 + r * 27.5, 11, WHITE); }).join("")}`,
  uk: `<rect width="768" height="512" fill="#012169"/><path d="M0,0L768,512M768,0L0,512" stroke="${WHITE}" stroke-width="100"/><path d="M0,0L768,512M768,0L0,512" stroke="#c8102e" stroke-width="36"/>
       <path d="M299,0H469V512H299ZM0,171H768V341H0Z" fill="${WHITE}"/><path d="M333,0H435V512H333ZM0,205H768V307H0Z" fill="#c8102e"/>`,
  cn: `<rect width="768" height="512" fill="#de2910"/>${star(128, 128, 77, "#ffde00")}${[[256, 51], [307, 102], [307, 179], [256, 230]].map(([x, y]) => star(x, y, 26, "#ffde00", 0.4)).join("")}`,
  eu: `<rect width="768" height="512" fill="#003399"/>${Array.from({ length: 12 }, (_, i) => star(384 + 170 * Math.sin((i * Math.PI) / 6), 256 - 170 * Math.cos((i * Math.PI) / 6), 28, "#ffcc00")).join("")}`,
};

async function buildFlags() {
  for (const [code, body] of Object.entries(FLAG_SVGS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="512">${body}</svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, `flag-${code}.png`));
  }
  console.log("WROTE", Object.keys(FLAG_SVGS).length, "flags");
}

// 5. Quiet satin walnut veneer (1024x1024): fine straight grain with small steps in tone, as on the summit table
async function buildWalnutTexture() {
  const S = 1024;
  const palette = ["#4d3023", "#573628", "#5b392a", "#4f3124", "#5e3b2c", "#523326"];
  const step = (i, mul) => ((i * mul) % 97) / 97;
  const grain = [];
  for (let i = 0; i < 420; i++) {
    const y = step(i, 41) * S * 0.01 + (i / 420) * S;
    const h = 0.8 + step(i, 29) * 2.6;
    const drift = (step(i, 53) - 0.5) * 5;
    grain.push(`<path d="M 0,${y.toFixed(1)} Q 512,${(y + drift).toFixed(1)} 1024,${y.toFixed(1)}" fill="none" stroke="${palette[i % palette.length]}" stroke-width="${h.toFixed(1)}" opacity="${(0.3 + step(i, 61) * 0.35).toFixed(2)}"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <rect width="${S}" height="${S}" fill="#543427"/>
    ${grain.join("\n")}
  </svg>`;
  await sharp(Buffer.from(svg)).removeAlpha().linear([1.33, 1.46, 1.82], [0, 0, 0]).png().toFile(path.join(OUT, "walnut-grain.png"));
  console.log("WROTE walnut-grain.png");
}

await buildNameplatesAtlas();
await buildStageBackdrop();
await buildColumnTexture();
await buildScreen();
await buildCarpet();
await buildFlags();
await buildWalnutTexture();
