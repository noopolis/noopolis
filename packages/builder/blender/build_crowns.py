"""Grow the trees of the Detailed look: src/worlds/shared/three/trees/grown.
python3 blender/build_crowns.py <scans> <out folder> elm,linden,plane,cherry,chestnut,oak,birch   (numpy, scipy, Pillow; basisu 2.50 on PATH)
Writes a file for each kind (skeletons and twigs) and foliage.ktx2: leaves, bark and far sheet of each kind, and after the
elm's leaves the bare twigs that all kinds share, and last the boughs. trees/AGENTS.md names the scans."""
import sys, json, struct, subprocess, os, glob
from multiprocessing import Pool
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image
from crowns_grow import *
import crowns_far as far
import crowns_twigs as spray
SCANS, OUT = sys.argv[1:3]
REACH = 1.6
RDO = sys.argv[5] if len(sys.argv) > 5 else "1.0"
def octo(v):
    v = v / np.abs(v).sum(1, keepdims=True); p = v[:, [0, 2]].copy(); low = v[:, 1] < 0
    p[low] = (1 - np.abs(p[low][:, ::-1])) * np.where(p[low] >= 0, 1, -1); return np.round(p * 127).astype(np.int8)
def simple(chain, p, r):
    """Leave out nodes that lie on the line between their neighbours."""
    keep = [0]; i = 0
    while i < len(chain) - 1:
        j = i + 1
        while j + 1 < len(chain):
            a, b = p[chain[i]], p[chain[j + 1]]; ab = b - a; m = p[chain[i + 1:j + 1]]
            t = np.clip(((m - a) @ ab) / (ab @ ab), 0, 1); off = np.linalg.norm(m - a - t[:, None] * ab, axis=1)
            if off.max() > .012 + .22 * r[chain[j]] or j + 1 - i > 9: break
            j += 1
        keep.append(j); i = j
    return [chain[k] for k in keep]
def tree(form, seed):
    p, parent, r, cards, sky = grow(form, seed); H = form["height"]; rng = np.random.default_rng(seed)
    top = max(p[:, 1].max(), (cards[:, 1] + cards[:, 4] * cards[:, 9]).max())
    order = rng.permutation(len(cards)); cards, sky = cards[order], sky[order]
    blob, ends = b"", []
    c = np.zeros(len(cards), dtype=[("p", "<i2", 3), ("d", "i1", 2), ("n", "i1", 2), ("s", "u1"), ("o", "u1")])
    c["p"] = np.round(cards[:, :3] / top / REACH * 32767); c["d"], c["n"] = octo(cards[:, 3:6]), octo(cards[:, 6:9])
    c["s"] = np.round(cards[:, 9] / top * 255 / .12); c["o"] = np.round(np.clip(sky, 0, 1) * 255)
    chains = [simple(b, p, r) for b in branches(p, parent, r, form.get("thin", .0165))]
    n = np.concatenate([[(*p[i], min(r[i], r[b[1]] * 1.15) if k == 0 and b[0] else r[i]) for k, i in enumerate(b)] for b in chains])
    w = np.zeros(len(n), dtype=[("p", "<i2", 3), ("r", "<u2")]); w["p"] = np.round(n[:, :3] / top / REACH * 32767); w["r"] = np.round(np.clip(n[:, 3] / top / .05, 0, 1) * 65535)
    return c.tobytes() + w.tobytes(), dict(twigs=len(c), chains=[len(b) for b in chains])
def birch():
    """White bark that peels in bands, with thin dark lines across it and few black cracked scars: these are the furrows of Bark001."""
    rng, n = np.random.default_rng(8), 512; old = picture("Bark001")
    noise = lambda *size: (lambda g: (g - g.mean()) / g.std())(gaussian_filter(rng.normal(size=(n, n)), size, mode="wrap"))
    rough = noise(5, 7); scar = np.clip((noise(14, 34) + .45 * rough - 1.75) / .35, 0, 1)
    lines = np.clip((noise(1.2, 16) + .25 * noise(2, 3) - 1.75) / .5, 0, 1) * np.clip(.6 + .5 * noise(40, 40), 0, 1)
    peel = noise(2.5, 40); tone = (.56 + .022 * noise(2, 26) + .02 * peel) * (1 - .6 * lines); tone = tone * (1 - scar) + old[..., 2] * .36 * scar
    relief = np.dstack([np.full((n, n), .5), np.clip(.5 + .54 * np.gradient(peel, axis=0), 0, 1)])
    relief = old[..., :2] * scar[..., None] + relief * (1 - scar[..., None]); return np.dstack([relief, np.clip(tone, 0, 1), np.ones((n, n))])
def picture(name, patches=False):
    """R, G: relief, B: lightness, A: how much of it wears the bark's first colour. The rest is the fresh bark of a plane."""
    first = lambda *keys: next(f for k in keys for f in glob.glob(f"{SCANS}/{name}/*{k}*") if f[-3:] in ("png", "jpg"))
    im = lambda *k: np.asarray(Image.open(first(*k)).convert("RGB").resize((512, 512), Image.LANCZOS), np.float32) / 255
    nor, col = im("NormalGL", "nor_gl"), im("Color", "diff"); y = col @ [.3, .59, .11]
    fresh = np.clip((gaussian_filter(y, 2.6, mode="wrap") / np.median(y) - .95) / .08, 0, 1) if patches else 0 * y
    y = y / y.mean() * (np.where(fresh > .5, 1.02, .9) if patches else 1)
    return np.dstack([nor[..., :2], np.clip(y * .5, 0, 1), 1 - fresh])
def kind(name):
    form = KINDS[name]; trees = [tree(form, s) for s in form["seeds"]]
    body = b"".join(t[0] for t in trees); body += b"\0" * (-len(body) % 4)
    head = json.dumps(dict(asset=dict(version="2.0", generator="noopolis blender/build_crowns.py"), buffers=[dict(byteLength=len(body))], extras=dict(kind=name, trees=[t[1] for t in trees])), separators=(",", ":")).encode(); head += b" " * (-len(head) % 4)
    open(f"{OUT}/{name}.glb", "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(body)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(body), b"BIN\0") + body)
    print(name, len(body), [(t[1]["twigs"], len(t[1]["chains"]), sum(t[1]["chains"])) for t in trees], flush=True)
    leaves = spray.scans(f"{SCANS}/{form['scan']}")
    sheets = [spray.sheet_of(leaves, 5, **form["twig"]), birch() if form["bark"] == "birch" else picture(form["bark"], form.get("patches", False)), far.sheet(form, form["seeds"], leaves)]
    # Two kinds may wear one bark picture: it belongs to the first of them.
    if "leaves_of" in form: sheets[0] = None
    if "flowers" in form: sheets += [spray.sheet_of(leaves, 5, **form["flowers"]), far.sheet(form, form["seeds"], leaves, "flowers")]
    if any(k != name and KINDS[k]["bark"] == form["bark"] for k in sys.argv[3].split(",")[:sys.argv[3].split(",").index(name)]): sheets.pop(1)
    if name == "elm": sheets.insert(1, spray.sheet_of(leaves, 5, bare=True, **form["twig"]))
    return [s for s in sheets if s is not None]
if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with Pool(3) as pool: layers = sum(pool.map(kind, sys.argv[3].split(",")), [])
    layers += [spray.sheet_of(spray.scans(f"{SCANS}/{scan}"), 5, **style) for scan, style in BOUGHS]
    names = []
    for k, q in enumerate(layers):
        f = f"{OUT}/l{k}.png"; Image.fromarray(np.round(np.clip(q, 0, 1) * 255).astype("uint8"), "RGBA").save(f); names.append(f)
    subprocess.run(["basisu", "-linear", "-ktx2", "-uastc", "-uastc_level", "2", "-uastc_rdo_l", RDO, "-tex_array", "-tex_type", "2darray", "-mipmap", "-mip_filter", "box", *sum((["-file", f] for f in names), []), "-output_file", f"{OUT}/foliage.ktx2"], check=True, stdout=subprocess.DEVNULL)
    print({f: os.path.getsize(f"{OUT}/{f}") for f in os.listdir(OUT) if f[-3:] != "png"})
