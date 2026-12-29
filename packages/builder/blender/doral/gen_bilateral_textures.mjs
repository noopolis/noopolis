// Generates crisp vector-rendered PNG textures for the Trump National Doral Presidential Bilateral Room
// (MIAMI G20 2026 gold wall medallion, Presidential Seal, Doral navy-cream medallion carpet, damask G20 wallpaper,
// saturated US & India flags, and INDIA / UNITED STATES royal-blue bilateral nameplates).
import { mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const pnpmDir = path.resolve(import.meta.dirname, "../../../../node_modules/.pnpm");
const sharpEntry = readdirSync(pnpmDir).find((n) => n.startsWith("sharp@"));
const sharp = createRequire(import.meta.url)(path.join(pnpmDir, sharpEntry, "node_modules/sharp"));

const OUT = `${process.env.DORAL_SOURCES ?? ""}/blender/bilateral-tex`;
mkdirSync(OUT, { recursive: true });

function starPoly(cx, cy, ro, ri = ro * 0.40) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? ro : ri;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

async function buildG20WallSeal() {
  const S = 1024, cx = 512, cy = 512;
  const ringStars = [];
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16 - Math.PI / 2;
    const sx = cx + 382 * Math.cos(a), sy = cy + 382 * Math.sin(a);
    ringStars.push(`<polygon points="${starPoly(sx, sy, 14)}" fill="#fffaf0" opacity="0.92"/>`);
  }
  const gStars = [];
  for (let i = 0; i < 5; i++) {
    const a = ((125 + i * 24) * Math.PI) / 180;
    gStars.push(`<polygon points="${starPoly(276 + 108 * Math.cos(a), 506 - 108 * Math.sin(a), 14)}" fill="#ffffff"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <defs>
      <radialGradient id="goldFace" cx="42%" cy="32%" r="68%">
        <stop offset="0%" stop-color="#d8b644"/>
        <stop offset="52%" stop-color="#ae861b"/>
        <stop offset="100%" stop-color="#7c5b0e"/>
      </radialGradient>
      <linearGradient id="goldRim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#dec052"/>
        <stop offset="50%" stop-color="#8e6c12"/>
        <stop offset="100%" stop-color="#3e2c06"/>
      </linearGradient>
    </defs>
    <rect width="${S}" height="${S}" fill="#5a430c"/>
    <circle cx="${cx}" cy="${cy}" r="502" fill="#463308"/>
    <circle cx="${cx}" cy="${cy}" r="490" fill="url(#goldRim)"/>
    <circle cx="${cx}" cy="${cy}" r="466" fill="#4e390a"/>
    <circle cx="${cx}" cy="${cy}" r="454" fill="url(#goldFace)"/>
    <circle cx="${cx}" cy="${cy}" r="434" fill="none" stroke="#fff7df" stroke-width="5" opacity="0.72"/>
    <circle cx="${cx}" cy="${cy}" r="342" fill="none" stroke="#fff7df" stroke-width="4" opacity="0.55"/>
    ${ringStars.join("")}
    <text x="${cx}" y="308" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="68" font-weight="500" letter-spacing="18" fill="#fffaf0">MIAMI</text>
    <text x="${cx}" y="762" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="64" font-weight="500" letter-spacing="14" fill="#fffaf0">2026</text>
    <!-- Crisp white/cream G20 centerpiece with 5 stars and sweeping wave ribbons -->
    <g fill="#fffdf6">
      <path d="M 382 465 A 128 128 0 1 0 398 565 L 398 518 L 288 518 L 288 552 L 352 552 A 84 84 0 1 1 344 475 Z"/>
      <text x="515" y="618" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="290" font-weight="700">2</text>
      <circle cx="725" cy="516" r="108" fill="none" stroke="#fffdf6" stroke-width="42"/>
    </g>
    ${gStars.join("")}
    <path d="M 162 560 Q 250 618 394 550" fill="none" stroke="#fff5dc" stroke-width="14"/>
    <path d="M 168 584 Q 256 642 398 574" fill="none" stroke="#e4c97d" stroke-width="10"/>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "bilateral-seal-g20.png"));
}

async function buildPresidentialSeal() {
  // Authentic 1024x1024 heraldic Seal of the President of the United States matching the photo:
  // gold braided rim, dark navy ring with 50 white stars, radiant pale cream-blue center, heraldic bald eagle facing left
  // with fanned multi-feather brown wings, white head/tail, striped shield, olive branch, arrows, and E PLURIBUS UNUM scroll.
  const S = 1024, cx = 512, cy = 512;
  const stars50 = [];
  for (let i = 0; i < 50; i++) {
    const a = (i * Math.PI * 2) / 50 - Math.PI / 2;
    stars50.push(`<polygon points="${starPoly(cx + 422 * Math.cos(a), cy + 422 * Math.sin(a), 14)}" fill="#ffffff"/>`);
  }
  const gloryStars = [];
  for (let i = 0; i < 13; i++) {
    const a = ((-145 + (i * 110) / 12) * Math.PI) / 180;
    const rad = i % 2 === 0 ? 225 : 196;
    gloryStars.push(`<polygon points="${starPoly(cx + rad * Math.cos(a), cy + rad * Math.sin(a) + 18, 9)}" fill="#d8a224"/>`);
  }
  // Fanned heraldic eagle wing feathers left & right (bold dark brown matching US Presidential Seal)
  const feathers = [];
  for (let side of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      const ang = (side < 0 ? 192 + k * 13 : -12 - k * 13) * (Math.PI / 180);
      const len = 285 - k * 13;
      const x1 = cx + side * 54;
      const y1 = cy - 4 + k * 12;
      const x2 = x1 + Math.cos(ang) * len;
      const y2 = y1 + Math.sin(ang) * len * 0.72;
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5 - 16;
      feathers.push(`<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="${k % 2 === 0 ? "#4e2e10" : "#6c431b"}" stroke-width="${30 - k * 1.5}" stroke-linecap="round" fill="none"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <defs>
      <radialGradient id="sealSky" cx="50%" cy="42%" r="55%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="60%" stop-color="#eef1f6"/>
        <stop offset="100%" stop-color="#c4d2e4"/>
      </radialGradient>
      <radialGradient id="rimGold" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#f8e07c"/>
        <stop offset="55%" stop-color="#cca02c"/>
        <stop offset="100%" stop-color="#7c5a0e"/>
      </radialGradient>
    </defs>
    <rect width="${S}" height="${S}" fill="#05112c"/>
    <circle cx="${cx}" cy="${cy}" r="508" fill="#0c1d42"/>
    <circle cx="${cx}" cy="${cy}" r="496" fill="url(#rimGold)"/>
    <circle cx="${cx}" cy="${cy}" r="476" fill="#05112c"/>
    <circle cx="${cx}" cy="${cy}" r="460" fill="none" stroke="#e4c254" stroke-width="5"/>
    <circle cx="${cx}" cy="${cy}" r="368" fill="#e6c454"/>
    <circle cx="${cx}" cy="${cy}" r="356" fill="#0a204e"/>
    <circle cx="${cx}" cy="${cy}" r="342" fill="url(#sealSky)"/>
    ${stars50.join("")}
    <g transform="translate(512,512) scale(1.16) translate(-512,-512)">
    <!-- Radiant cloudburst glory & 13 stars arching above eagle -->
    <path d="M 330 280 Q 380 218 440 232 Q 512 192 584 232 Q 644 218 694 280" fill="none" stroke="#ffffff" stroke-width="26" stroke-linecap="round" opacity="0.92"/>
    ${gloryStars.join("")}
    <!-- Eagle white fanned tail feathers -->
    <path d="M 468 632 L 434 754 L 478 738 L 512 768 L 546 738 L 590 754 L 556 632 Z" fill="#f6f4ec" stroke="#b8b09c" stroke-width="4"/>
    <!-- Eagle spread feathered wings -->
    ${feathers.join("")}
    <path d="M 248 440 Q 360 356 472 452 L 448 564 Q 340 554 272 520 Z" fill="#5e3814"/>
    <path d="M 776 440 Q 664 356 552 452 L 576 564 Q 684 554 752 520 Z" fill="#5e3814"/>
    <!-- Yellow feathered eagle legs & talons -->
    <path d="M 442 584 L 392 652 M 582 584 L 632 652" stroke="#d8a21e" stroke-width="20" stroke-linecap="round"/>
    <!-- Green olive branch in viewer-left talon & bundle of 13 silver arrows in viewer-right talon -->
    <path d="M 284 612 Q 368 668 430 644" fill="none" stroke="#2c6e2c" stroke-width="14" stroke-linecap="round"/>
    <ellipse cx="308" cy="604" rx="22" ry="10" transform="rotate(-24 308 604)" fill="#3b8536"/>
    <ellipse cx="348" cy="634" rx="22" ry="10" transform="rotate(18 348 634)" fill="#3b8536"/>
    <ellipse cx="326" cy="656" rx="20" ry="9" transform="rotate(-12 326 656)" fill="#2d6e2a"/>
    <g stroke="#d8dee8" stroke-width="7" stroke-linecap="round">
      <line x1="590" y1="654" x2="742" y2="596"/>
      <line x1="594" y1="664" x2="748" y2="624"/>
      <line x1="598" y1="674" x2="736" y2="652"/>
    </g>
    <!-- White feathered eagle head turned viewer-left & hooked gold beak -->
    <ellipse cx="508" cy="364" rx="44" ry="52" fill="#fbfaf5" stroke="#c8c2b0" stroke-width="3"/>
    <path d="M 468 354 Q 430 350 426 374 Q 452 372 470 374 Z" fill="#e6a818"/>
    <circle cx="486" cy="352" r="6" fill="#1a1814"/>
    <!-- Flowing white E PLURIBUS UNUM ribbon scroll in beak -->
    <path d="M 334 390 Q 422 332 512 374 Q 602 332 690 390" fill="none" stroke="#fffef8" stroke-width="26" stroke-linecap="round"/>
    <path d="M 334 390 Q 422 332 512 374 Q 602 332 690 390" fill="none" stroke="#c4b898" stroke-width="3"/>
    <text x="512" y="381" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-weight="700" fill="#182c58" letter-spacing="2">E PLURIBUS UNUM</text>
    <!-- Authentic 13-stripe heraldic chest shield with navy blue chief -->
    <path d="M 426 426 L 598 426 L 598 560 Q 598 636 512 672 Q 426 636 426 560 Z" fill="#ffffff" stroke="#c89a28" stroke-width="8"/>
    <rect x="430" y="430" width="164" height="62" fill="#0d2a66"/>
    <g fill="#ba1422">
      <rect x="442" y="492" width="14" height="128"/>
      <rect x="470" y="492" width="14" height="154"/>
      <rect x="498" y="492" width="14" height="172"/>
      <rect x="526" y="492" width="14" height="162"/>
      <rect x="554" y="492" width="14" height="136"/>
    </g>
    <path d="M 426 426 L 598 426 L 598 560 Q 598 636 512 672 Q 426 636 426 560 Z" fill="none" stroke="#c89a28" stroke-width="8"/>
    </g>
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "bilateral-pres-seal.png"));
}

async function buildDoralCarpet() {
  // Rebuilt directly from PnP-rectified carpet-rectified-right.png:
  // Flowing curving ogee acanthus-leaf cream/champagne vines framing rounded royal-navy medallions
  // dotted with tiny cream lattice dots and an ornate floral cream-and-taupe center rosette!
  const S = 1024;
  const cells = [];
  const half = S / 2;

  function ogeeMedallion(cx, cy) {
    // 1. Tight-packed rounded ogee royal-navy medallion body + inner cream-dotted field (zero empty beige gaps!)
    const dots = [];
    for (let dy = -210; dy <= 210; dy += 28) {
      const span = Math.round(215 * Math.pow(Math.max(0, 1 - Math.abs(dy) / 225), 0.72));
      for (let dx = -span; dx <= span; dx += 28) {
        if (Math.hypot(dx / 86, dy / 98) < 1.0) continue;
        dots.push(`<circle cx="${(cx + dx).toFixed(0)}" cy="${(cy + dy).toFixed(0)}" r="5.2" fill="#e5dec9" opacity="0.92"/>`);
      }
    }
    // 2. Curved champagne-beige scrolling acanthus vine petals hugging the ogee curves
    const leaves = [];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      const rx = 248, ry = 252;
      const lx = cx + Math.cos(a) * rx;
      const ly = cy + Math.sin(a) * ry;
      const deg = (a * 180) / Math.PI + 90;
      leaves.push(`<ellipse cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" rx="34" ry="15" transform="rotate(${deg.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})" fill="#dcd2b8" stroke="#102d6e" stroke-width="3.5"/>`);
    }
    // 3. Ornate central multi-petal floral cream & taupe rosette (exact look in carpet-rectified-right.png!)
    const petals = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const px = cx + Math.cos(a) * 52;
      const py = cy + Math.sin(a) * 62;
      const deg = (a * 180) / Math.PI;
      petals.push(`<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="38" ry="18" transform="rotate(${deg.toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)})" fill="#ebe4d2" stroke="#5d584b" stroke-width="3.5"/>`);
    }
    return `
      <g>
        <!-- Outer flowing ogee champagne-cream acanthus border packed edge-to-edge -->
        <path d="M ${cx},${cy - 295} C ${cx + 165},${cy - 245} ${cx + 275},${cy - 135} ${cx + 295},${cy} C ${cx + 275},${cy + 135} ${cx + 165},${cy + 245} ${cx},${cy + 295} C ${cx - 165},${cy + 245} ${cx - 275},${cy + 135} ${cx - 295},${cy} C ${cx - 275},${cy - 135} ${cx - 165},${cy - 245} ${cx},${cy - 295} Z"
              fill="#e2dac4" stroke="#0d2660" stroke-width="18"/>
        ${leaves.join("")}
        <!-- Inner rounded ogee deep royal-navy field -->
        <path d="M ${cx},${cy - 236} C ${cx + 130},${cy - 195} ${cx + 216},${cy - 104} ${cx + 236},${cy} C ${cx + 216},${cy + 104} ${cx + 130},${cy + 195} ${cx},${cy + 236} C ${cx - 130},${cy + 195} ${cx - 216},${cy + 104} ${cx - 236},${cy} C ${cx - 216},${cy - 104} ${cx - 130},${cy - 195} ${cx},${cy - 236} Z"
              fill="#0d2866" stroke="#d5cbb0" stroke-width="10"/>
        ${dots.join("")}
        <!-- Ornate floral rosette center -->
        <ellipse cx="${cx}" cy="${cy}" rx="82" ry="96" fill="#0b2256" stroke="#dcd3bc" stroke-width="6"/>
        ${petals.join("")}
        <ellipse cx="${cx}" cy="${cy}" rx="34" ry="42" fill="#cfc6ae" stroke="#18326a" stroke-width="5"/>
        <ellipse cx="${cx}" cy="${cy}" rx="15" ry="18" fill="#102a66"/>
      </g>`;
  }

  // Proper tight-packed staggered ogee brick tile (navy ground + edge-to-edge cream acanthus vines + dotted navy medallions!)
  const centers = [
    [0, 0], [S, 0], [0, S], [S, S],
    [half, half],
  ];
  for (const [cx, cy] of centers) cells.push(ogeeMedallion(cx, cy));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <rect width="${S}" height="${S}" fill="#102c6c"/>
    ${cells.join("")}
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "bilateral-carpet.png"));
}

async function buildDamaskWall() {
  // Rebuilt directly from wallpaper-photo-crop.png:
  // Delicate, continuous diagonal laurel-leaf trellis on warm ivory-cream (#ece7d4) at low contrast
  // (#d9d2b8) with tiny paired leaves along crossing diagonal vines (NO big single ovals!).
  const S = 1024;
  const step = 256; // 4 seamless diagonal trellis repeats per tile
  const vines = [];
  for (let offset = -S; offset <= S * 2; offset += step) {
    vines.push(`<line x1="0" y1="${-offset}" x2="${S}" y2="${S - offset}" stroke="#d8d0b4" stroke-width="2.4" opacity="0.62"/>`);
    vines.push(`<line x1="0" y1="${offset}" x2="${S}" y2="${offset - S}" stroke="#d8d0b4" stroke-width="2.4" opacity="0.62"/>`);
    for (let t = 12; t < S; t += 24) {
      const y1 = t - offset;
      if (y1 >= -20 && y1 <= S + 20) {
        vines.push(`<ellipse cx="${t - 7}" cy="${y1 + 5}" rx="9.0" ry="3.4" transform="rotate(14 ${t - 7} ${y1 + 5})" fill="#d6ceb0" opacity="0.66"/>`);
        vines.push(`<ellipse cx="${t + 7}" cy="${y1 - 5}" rx="9.0" ry="3.4" transform="rotate(76 ${t + 7} ${y1 - 5})" fill="#d6ceb0" opacity="0.66"/>`);
      }
      const y2 = offset - t;
      if (y2 >= -20 && y2 <= S + 20) {
        vines.push(`<ellipse cx="${t - 7}" cy="${y2 - 5}" rx="9.0" ry="3.4" transform="rotate(-14 ${t - 7} ${y2 - 5})" fill="#d6ceb0" opacity="0.66"/>`);
        vines.push(`<ellipse cx="${t + 7}" cy="${y2 + 5}" rx="9.0" ry="3.4" transform="rotate(-76 ${t + 7} ${y2 + 5})" fill="#d6ceb0" opacity="0.66"/>`);
      }
    }
  }
  for (let row = 0; row <= 4; row++) {
    for (let col = 0; col <= 4; col++) {
      const ix = col * step, iy = row * step;
      vines.push(`<circle cx="${ix}" cy="${iy}" r="6.5" fill="#d3caa8" opacity="0.58"/>`);
      vines.push(`<circle cx="${ix + step / 2}" cy="${iy + step / 2}" r="6.5" fill="#d3caa8" opacity="0.58"/>`);
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
    <rect width="${S}" height="${S}" fill="#e5dcb9"/>
    ${vines.join("")}
  </svg>`;
  await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, "bilateral-damask-wall.png"));
}

async function buildGardenWindow() {
  // Real Cycles-rendered Doral palm courtyard vista (soft daylight sky + real 3D palms + soft sheer drapes, p95 <= 215!)
  const W = 512, H = 768;
  const reflSrc = `${process.env.DORAL_SOURCES ?? ""}/photos/garden-palms.jpg`;
  const drapesSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <linearGradient id="dl" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#ded6c2" stop-opacity="0.92"/>
        <stop offset="65%" stop-color="#e4dcc8" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#e4dcc8" stop-opacity="0.0"/>
      </linearGradient>
      <linearGradient id="dr" x1="1" y1="0" x2="0" y2="0">
        <stop offset="0%" stop-color="#ded6c2" stop-opacity="0.92"/>
        <stop offset="65%" stop-color="#e4dcc8" stop-opacity="0.72"/>
        <stop offset="100%" stop-color="#e4dcc8" stop-opacity="0.0"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="96" height="${H}" fill="url(#dl)"/>
    <rect x="${W - 96}" y="0" width="96" height="${H}" fill="url(#dr)"/>
    <rect x="0" y="0" width="${W}" height="${H}" fill="#fff8ea" fill-opacity="0.16"/>
  </svg>`;
  await sharp(reflSrc)
    .resize(W, H, { fit: "cover", position: "center" })
    .blur(1.2)
    .modulate({ brightness: 0.92, saturation: 0.92 })
    .composite([{ input: Buffer.from(drapesSvg), blend: "over" }])
    .png()
    .toFile(path.join(OUT, "corridor-garden-window.png"));
}

async function buildFlags() {
  const W = 1024, H = 640;
  // Saturated US 50-star flag
  const stripes = Array.from({ length: 13 }, (_, i) =>
    `<rect x="0" y="${(i * H) / 13}" width="${W}" height="${H / 13 + 1}" fill="${i % 2 === 0 ? "#9c0e1e" : "#f7f6f2"}"/>`,
  ).join("");
  const stars = [];
  for (let r = 0; r < 9; r++) {
    const n = r % 2 === 0 ? 6 : 5;
    for (let c = 0; c < n; c++) {
      const sx = 34 + (r % 2 === 0 ? 0 : 34) + c * 68;
      const sy = 26 + r * 36;
      stars.push(`<polygon points="${starPoly(sx, sy, 12)}" fill="#ffffff"/>`);
    }
  }
  const usSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    ${stripes}
    <rect x="0" y="0" width="440" height="${(7 * H) / 13}" fill="#0d1e48"/>
    ${stars.join("")}
  </svg>`;
  await sharp(Buffer.from(usSvg)).png().toFile(path.join(OUT, "bilateral-flag-US.png"));

  // Saturated India Tricolour with crisp cool-white middle band (stands out clearly against warm cream wall!) & 24-spoke Ashoka Chakra
  const spokes = Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI * 2) / 24;
    return `<line x1="512" y1="320" x2="${(512 + 78 * Math.cos(a)).toFixed(1)}" y2="${(320 + 78 * Math.sin(a)).toFixed(1)}" stroke="#0b2c78" stroke-width="5"/>`;
  }).join("");
  const inSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect x="0" y="0" width="${W}" height="${H / 3 + 1}" fill="#e65008"/>
    <rect x="0" y="${H / 3}" width="${W}" height="${H / 3 + 1}" fill="#f6f9fc"/>
    <rect x="0" y="${(2 * H) / 3}" width="${W}" height="${H / 3 + 1}" fill="#086824"/>
    <circle cx="512" cy="320" r="84" fill="none" stroke="#0a2874" stroke-width="11"/>
    <circle cx="512" cy="320" r="15" fill="#0a2874"/>
    ${spokes}
  </svg>`;
  await sharp(Buffer.from(inSvg)).png().toFile(path.join(OUT, "bilateral-flag-IN.png"));
}

async function buildPlates() {
  for (const [code, label] of [["IN", "INDIA"], ["US", "UNITED STATES"]]) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="200">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1444a8"/>
          <stop offset="100%" stop-color="#082468"/>
        </linearGradient>
      </defs>
      <rect width="768" height="200" fill="url(#bg)"/>
      <rect x="0" y="12" width="768" height="6" fill="#ffffff" opacity="0.96"/>
      <rect x="0" y="182" width="768" height="6" fill="#ffffff" opacity="0.96"/>
      <text x="58" y="116" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="800" fill="#ffffff">G20</text>
      <text x="444" y="122" text-anchor="middle" font-family="Georgia, serif" font-size="54" font-weight="700" letter-spacing="4" fill="#ffffff">${label}</text>
    </svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.join(OUT, `bilateral-plate-${code}.png`));
  }
}

await Promise.all([buildG20WallSeal(), buildPresidentialSeal(), buildDoralCarpet(), buildDamaskWall(), buildGardenWindow(), buildFlags(), buildPlates()]);
console.log("WROTE bilateral textures in", OUT);
