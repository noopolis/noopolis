# Campus Martius (AD 320 Imperial Rome)

This document records the Campus Martius district build inside Imperial Rome (`packages/registry/cities/rome/`).

## Extent, terrain and AD 320 ground levels

- Extent expanded to `lat 41.8832..41.9122`, `lon 12.4618..12.4988` (keeping `origin: [41.8925, 12.4853]` unchanged so Forum Romanum and existing Rome coordinates stay fixed).
- Bare ground stitches Regione Lazio CTRN 2002-2003 5 m DTM elements `374101` and `374062` (both CC BY 4.0) with 95 m overlap.
- AD 320 Campus Martius alluvial floodplain fill caps lower modern 16 to 20 m bare ground to 12.0 to 14.2 m a.s.l. (4 to 8 m below modern bare ground, matching Pantheon forecourt, Largo Argentina, Ara Pacis, Horologium Augusti and Piazza Navona published excavation levels). Zero SITAR geometry is used.
- Northern Tiber channel past Pons Neronianus, Pons Aelius, Tor di Nona and Mausoleum of Augustus is traced directly from the DTM `h < 9.5 m a.s.l.` riverbed.

## Street network and monuments

- Streets trace Public Domain Lanciani *Forma Urbis Romae* (1893-1901) plates: Via Lata north to Porta Flaminia, Via Recta, Via Tecta, Pons Aelius, Vicus Pallacinae and riverfront cross-streets.
- 58 bespoke Campus Martius landmarks join Rome's 18 Forum/Imperial landmarks (76 total), covering all 62 places in `packages/builder/scripts/rome-sources/places-campus-martius.json` plus 2 extra plan insulae.
- Generic ancient kits (`ancient-statue-kit.ts`, `ancient-basilica-kit.ts`, `ancient-insula-kit.ts`, `ancient-workshop-kit.ts`) supply statues of the gods, vaulted basilicas/auditoria, multi-storey brick insulae, fulleries, marble yards, horrea and faction stables without city-specific hardcoding.
- Per-building surface finishes (`skin-rome-materials.ts`) register all 20 Campus Martius material profiles under `rome.buildings` without changing non-Campus Martius Rome or Amsterdam.
- Public Domain Latin inscriptions (CIL VI / Res Gestae / classical sources) and interior opus sectile / mosaic panels register through `ancient-paintings-registry.ts`.
