# Street props models

Meshopt-compressed GLB packs for European street vehicles, bicycles, canal boats, houseboats and street furniture
at three levels of detail (`amsterdam-street-far.glb`, `amsterdam-street-mid.glb`, `amsterdam-street-near.glb`).

- Format: `body_glb` quantized vertices (`POSITION`, `COLOR_0` holding baked `(r, g, b, glow)`, `_PART`, `Uint16` indices).
- Coordinates: `+X` forward, `+Y` up, `+Z` across, in real-world metres; street items rest at `Y = 0`, boats float with waterline at `Y = 0`.
- Sources: cleaned from Objaverse (`allenai/objaverse`) models in Blender (`--disable-autoexec`).
- Loaded lazily by distance through `../amsterdam-street-assets.ts`.
