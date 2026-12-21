# Customizable characters

Two fictional adult bases, `custom/man` and `custom/woman`, let a person's saved look (`person.appearance`) drive
both the live 3D body and the Appearance portrait. They are packed `noopolis.person-glb.v1` files
(`packages/builder/src/worlds/shared/three/characters/custom-*.glb`) with a `noopolis.person-custom.v1` block in
`asset.extras.customization` that names the face, identity, hair and wardrobe controls.

## Opt in

- A person wears a base only when its `character` is `custom/man` or `custom/woman`.
- Each base is a static asset of its own, fetched only when someone wearing it is drawn. A world without wearers
  fetches neither, and authored characters are unchanged.
- Wearers of one base share its parsed geometry and textures; each adds only its own bone matrices.

## Sources and licences

| Part | Source | Licence |
|---|---|---|
| Head mesh and face shape space | Google GNM Head v4 (code and v4 weights) | Apache 2.0 |
| Body and its 65-joint rig (`mpfb2-65`) | MakeHuman base body through MPFB2 | CC0 |
| Hair styles | MPFB2 hair assets | CC0 |
| Clothes (top, trousers, shoes, jacket, hat) | Tailored CC0 garments (`tailored-cc0.v1`) | CC0 |

- Faces are seeded identities in the GNM shape space. They are fictional and carry no public figure's likeness.
- The bases are adults and fully clothed. The always-worn layers (top, trousers, shoes) cover the body; the jacket and
  hat are optional and remove no skin.

## Rebuilding

The bases are baked offline from the body, head and garment sources above, then packed with
`node scripts/pack-person-glb.ts <baked.glb> <out.glb>` (meshopt geometry, WebP pictures).
