const stems = [
  "Pica",
  "Spool",
  "Rivet",
  "Prism",
  "Relay",
  "Quill",
  "Flux",
  "Latch",
  "Dial",
  "Switch",
  "Platen",
  "Glyph",
  "Gimbal",
  "Nib",
  "Patch",
  "Lumen",
  "Tuner",
  "Pixel",
  "Sprocket",
  "Coil",
  "Caliper",
  "Folio",
  "Kite",
  "Helix",
];

export function suggestCallSign(names: string[], random = Math.random): string {
  const used = new Set(names.map((n) => n.trim().toLowerCase()));
  const start = Math.floor(random() * stems.length * 12);
  for (let i = 0; ; i++) {
    const n = start + i,
      name = stems[n % stems.length] + "-" + (1 + Math.floor(n / stems.length));
    if (!used.has(name.toLowerCase())) return name;
  }
}
