"""The far pictures: each grown tree from four sides and from above, 128 points a tree, 15 of 16 cells in one 512 sheet.
R: bare tree, G: limbs seen between the leaves, B: lightness of the leaves with their share of the sky, A: leaves."""
import numpy as np
from PIL import Image
from crowns_grow import *
from crowns_draw import raster, mips, quads
import crowns_twigs as spray
WIDE = 1.06  # the picture's width in heights
def limbs(n, p, r, thin, M, scale, D, N):
    G = np.zeros((N, N))
    for ch in branches(n, p, r, thin):
        for a, b in zip(ch, ch[1:]):
            qa, qb = M(n[[a, b]]); m = int(max(2, np.hypot(*(qb - qa)[:2]) * 1.5))
            for s in np.linspace(0, 1, m):
                x, y, z = (qa * (1 - s) + qb * s)[:3]; w = max(.5, scale * (r[a] * (1 - s) + r[b] * s)); yy = np.arange(max(0, int(y - min(w, 2))), min(N, int(y + min(w, 2)) + 1)); xx = np.arange(max(0, int(x - w)), min(N, int(x + w) + 1))
                if not len(xx) or not len(yy): continue
                g = np.ix_(yy, xx); win = D[g] > z; tone = (.62 + .34 * np.clip((xx - x) / w, -1, 1))[None].repeat(len(yy), 0)
                D[g] = np.where(win, z, D[g]); G[g] = np.where(win, tone, G[g])
    return G
def sheet(form, seeds, leaves, dress="twig", cell=128, K=4):
    N = cell * K; tex, twig = mips(spray.sheet_of(leaves, 5, **form[dress])), mips(spray.sheet_of(leaves, 5, bare=True, **ELM["twig"])); out = np.zeros((cell * 4, cell * 4, 4)); k = 0
    # bare twigs are thinner than a point: lower their cut
    twig = [np.dstack([t[..., :3], np.where(t[..., 3] > max(.1, .5 - .09 * i), 1, 0)]) for i, t in enumerate(twig)]
    for seed in seeds:
        n, p, r, c, o = grow(form, seed); H = form["height"]; top = max(n[:, 1].max(), (c[:, 1] + c[:, 4] * c[:, 9]).max())
        order = np.random.default_rng(seed).permutation(len(c)); c, o = c[order], o[order]; uv = [(i % 4 % 2, i % 4 // 2) for i in range(len(c))]; Q = quads(c)
        for view in range(5):
            a = view * np.pi / 4; e = np.array([np.cos(a), 0, np.sin(a)]) if view < 4 else np.array([0, 1., 0])  # toward the eye
            right = np.array([e[2], 0, -e[0]]) if view < 4 else np.array([1., 0, 0]); up = np.array([0, 1., 0]) if view < 4 else np.array([0, 0, -1.]); s = N / top
            def M(q): q = np.atleast_2d(q); return np.stack([N / 2 + q @ right * s / WIDE, (N - q @ up * s) if view < 4 else (N / 2 - q @ up * s / WIDE), 60 - q @ e, np.ones(len(q))], 1)
            D = np.full((N, N), 1e9); G = np.full((N, N, 4), -1.); raster(Q, uv, None, M, N, N, tex, D, G); L = G[..., 3] >= 0
            Dw = D.copy(); wood = limbs(n, p, r, form.get("thin", .0165), M, s, Dw, N); seen = (wood > 0) & (Dw < D) ; leaf = L & ~seen
            tone = np.where(leaf, G[..., 2] * 2 * np.clip(o[np.maximum(G[..., 3], 0).astype(int)] * 1.75, 0, 1.4), 0)
            Db = np.full((N, N), 1e9); Gb = np.full((N, N, 4), -1.); raster(Q, uv, None, M, N, N, twig, Db, Gb); bare = np.where(Gb[..., 3] >= 0, .55, 0); w2 = limbs(n, p, r, form.get("thin", .0165), M, s, np.full((N, N), 1e9), N); bare = np.maximum(bare, w2)
            box = lambda v: v.reshape(cell, K, cell, K).mean((1, 3)); al = box(leaf.astype(float)); y0, x0 = k // 4 * cell, k % 4 * cell
            out[y0:y0 + cell, x0:x0 + cell] = np.dstack([box(bare), box(np.where(seen, wood, 0)), np.where(al > .01, box(tone) / np.maximum(al, .01), .5) * .5, al]); k += 1
    return np.clip(out, 0, 1)
