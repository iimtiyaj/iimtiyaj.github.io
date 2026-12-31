"""Builds one GLB per fighter: body, eyes, hair, layered costume, armour and baked skin textures.
usage: python3 build.py [id ...]"""
import io, json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy.spatial import cKDTree
from scipy import ndimage
from human import *
from designs import DESIGNS

OUT = os.environ.get('OUT', os.path.join(HERE, '../../assets/fighters'))


def normalize(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def vnormals(P, tris):
    n = np.zeros_like(P)
    fn = np.cross(P[tris[:, 1]] - P[tris[:, 0]], P[tris[:, 2]] - P[tris[:, 0]])
    for k in range(3):
        np.add.at(n, tris[:, k], fn)
    return normalize(n)


def smooth_step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Mesh:
    """vertices carry: position, uv, weights over all bones, sway factor"""

    def __init__(self, P, tris, W, uv=None, sway=None, color=None):
        self.P, self.tris, self.W = np.asarray(P, float), np.asarray(tris, int).reshape(-1, 3), np.asarray(W, float)
        n = len(self.P)
        self.uv = np.zeros((n, 2)) if uv is None else uv
        self.sway = np.zeros(n) if sway is None else sway
        self.color = color

    def compact(self):
        used = np.unique(self.tris)
        m = -np.ones(len(self.P), int)
        m[used] = np.arange(len(used))
        return Mesh(self.P[used], m[self.tris], self.W[used], self.uv[used], self.sway[used],
                    None if self.color is None else self.color[used])


# ---------- body surface ----------
def body_surface(b):
    """welded body mesh plus per-corner UVs"""
    tris, uvt = [], []
    for f, t in FACES['body']:
        for k in range(1, len(f) - 1):
            tris.append([f[0], f[k], f[k + 1]])
            uvt.append([t[0], t[k], t[k + 1]])
    return np.array(tris), np.array(uvt)


class Fields:
    """body-shape independent coordinates used to cut garments"""

    def __init__(self, b):
        v, J = b.shaped[:BODY_N], b.joint_shaped
        W = b.Wfull[:BODY_N]
        col = lambda names: W[:, [BI[n] for n in names]].sum(1)
        self.arm_w = np.zeros(BODY_N)
        self.arm_t = np.zeros(BODY_N)
        self.leg_w = np.zeros(BODY_N)
        self.leg_t = np.zeros(BODY_N)
        for s, sign in (('l', 1), ('r', -1)):
            side = v[:, 0] * sign > 0
            arm = col([n for n in NAMES if n.endswith('_' + s) and n.split('_')[0] in ('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb')])
            leg = col([f'thigh_{s}', f'calf_{s}', f'foot_{s}', f'ball_{s}'])
            self.arm_w[side] = arm[side]
            self.leg_w[side] = leg[side]
            for target_t, chain, w in ((self.arm_t, ['upperarm', 'lowerarm', 'hand', 'middle_03'], arm), (self.leg_t, ['thigh', 'calf', 'foot', 'ball'], leg)):
                pts = [J[f'{c}_{s}'] for c in chain]
                best, t = np.full(BODY_N, 1e9), np.zeros(BODY_N)
                for k in range(3):
                    a, d = pts[k], pts[k + 1] - pts[k]
                    u = (v - a) @ d / (d @ d)
                    lo, hi = (-1 if k == 0 else 0), (2 if k == 2 else 1)
                    uc = np.clip(u, lo, hi)
                    dist = np.linalg.norm(v - (a + uc[:, None] * d), axis=1)
                    better = dist < best
                    best[better], t[better] = dist[better], k + uc[better]
                target_t[side] = t[side]
        hip = (J['thigh_l'][1] + J['thigh_r'][1]) / 2
        neck = J['neck_01'][1]
        self.h = (v[:, 1] - hip) / (neck - hip)
        self.headw = col(['neck_01', 'Head'])
        self.x, self.z = v[:, 0], v[:, 2]
        self.zc = J['spine_03'][2]
        self.v = v
        self.J = J
        self.H = neck - hip

    # region scalar fields: positive = inside
    def torso(self, lo=.1, hi=1.0, sleeve=0.0, v_width=0.0, v_depth=.6, open_=0.0):
        f = np.minimum(self.h - lo, hi - self.h) * self.H
        # keep off the neck
        f = np.minimum(f, (.55 - self.headw) * .2)
        if v_width or open_:
            front = self.z > self.zc
            w = open_ + v_width * np.clip((self.h - v_depth) / (1 - v_depth), 0, 1)
            f = np.where(front & (self.h > (0 if open_ else v_depth)), np.minimum(f, np.abs(self.x) - w), f)
        arm = (sleeve - self.arm_t) * .28
        t = smooth_step(.25, .75, self.arm_w)
        out = f * (1 - t) + np.minimum(arm, (self.h - .55) * .5) * t
        return out

    def legs(self, start=-1.0, end=2.0, waist=.22):
        f = np.minimum((waist - self.h) * self.H, (end - self.leg_t) * .4)
        if start > -1:
            f = np.minimum((self.leg_t - start) * .4, (end - self.leg_t) * .4)
            f = np.where(self.leg_w > .4, f, -.1)
        return np.where(self.arm_w > .3, -.1, f)

    def arms(self, start, end):
        f = np.minimum(self.arm_t - start, end - self.arm_t) * .28
        return np.where(self.arm_w > .45, f, -.1)

    def band(self, lo, hi):
        return np.where(self.arm_w > .35, -.1, np.minimum(self.h - lo, hi - self.h) * self.H)

    def patch(self, lo, hi, half, front=True, back=False):
        f = np.minimum(np.minimum(self.h - lo, hi - self.h) * self.H, half - np.abs(self.x))
        side = np.zeros(BODY_N, bool)
        if front:
            side |= self.z > self.zc
        if back:
            side |= self.z <= self.zc
        return np.where((self.arm_w < .35) & side & (self.headw < .5), f, -.1)


def clip(P, tris, W, f):
    """keep the part of the surface where f > 0, cutting triangles along f = 0"""
    P, W = list(P), list(W)
    cut, out, boundary = {}, [], []
    base = list(range(len(P)))

    def edge(a, b):
        key = (min(a, b), max(a, b))
        if key not in cut:
            i, j = key
            u = f[i] / (f[i] - f[j])
            cut[key] = len(P)
            P.append(P[i] + (P[j] - P[i]) * u)
            W.append(W[i] + (W[j] - W[i]) * u)
        return cut[key]

    inside = f > 0
    cnt = inside[tris].sum(1)
    out.extend(tris[cnt == 3].tolist())
    for t in tris[(cnt > 0) & (cnt < 3)]:
        poly, cuts = [], []
        for k in range(3):
            a, b = int(t[k]), int(t[(k + 1) % 3])
            if inside[a]:
                poly.append(a)
            if inside[a] != inside[b]:
                e = edge(a, b)
                poly.append(e)
                cuts.append((e, inside[a]))
        for k in range(1, len(poly) - 1):
            out.append([poly[0], poly[k], poly[k + 1]])
        # boundary segment, oriented along the kept polygon
        exit_ = [c for c, was in cuts if was]
        entry = [c for c, was in cuts if not was]
        boundary.append((exit_[0], entry[0]))
    return np.array(P), np.array(out, int).reshape(-1, 3), np.array(W), boundary


def laplacian(P, tris, fixed, iters, lam=.55):
    n = len(P)
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    deg = np.bincount(e[:, 0], minlength=n)
    for _ in range(iters):
        acc = np.zeros_like(P)
        np.add.at(acc, e[:, 0], P[e[:, 1]])
        avg = acc / np.maximum(deg, 1)[:, None]
        move = (avg - P) * lam
        move[fixed | (deg == 0)] = 0
        P = P + move
    return P


def shell(body_P, body_tris, body_W, field, off, smooth=2, rim=True, loose=None):
    """garment: cut the region, lift it along the normals. off may vary per vertex."""
    N = vnormals(body_P, body_tris)
    offs = np.broadcast_to(off, len(body_P)).astype(float)
    attrs = np.concatenate([body_W, N, offs[:, None]], 1)
    P, tris, A, boundary = clip(body_P, body_tris, attrs, field)
    if not len(tris):
        return None, []
    used = np.unique(tris)
    m = -np.ones(len(P), int)
    m[used] = np.arange(len(used))
    P, A, tris = P[used], A[used], m[tris]
    boundary = [(int(m[a]), int(m[b])) for a, b in boundary if m[a] >= 0 and m[b] >= 0]
    W, N, off_ = A[:, :-4], normalize(A[:, -4:-1]), A[:, -1]
    edge_v = np.zeros(len(P), bool)
    if boundary:
        edge_v[np.array(boundary).ravel()] = True
    Q = P + N * off_[:, None]
    if smooth:
        Q = laplacian(Q, tris, edge_v, smooth)
        d = ((Q - P) * N).sum(1)
        Q = Q + N * np.maximum(off_ * .75 - d, 0)[:, None]
    parts = Mesh(Q, tris, W)
    if rim and boundary:
        n = len(Q)
        inner = P + N * .001
        b = np.array(boundary)
        ids = np.unique(b)
        r = -np.ones(n, int)
        r[ids] = n + np.arange(len(ids))
        quads = []
        for a, c in boundary:
            quads += [[c, a, r[a]], [c, r[a], r[c]]]
        parts = Mesh(np.concatenate([Q, inner[ids]]), np.concatenate([tris, np.array(quads)]), np.concatenate([W, W[ids]]))
    edges = [(Q[a], Q[c], W[a], W[c]) for a, c in boundary]
    return parts, edges


def piping(edges, r=.006, sides=4):
    """raised trim running along a garment's cut edges"""
    if not edges:
        return None
    P, W, T = [], [], []
    for a, c, wa, wc in edges:
        d = c - a
        L = np.linalg.norm(d)
        if L < 1e-4:
            continue
        d = d / L
        u = normalize(np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]))
        w = np.cross(d, u)
        base = len(P)
        for p, ww in ((a - d * r * .5, wa), (c + d * r * .5, wc)):
            for k in range(sides):
                t = 2 * np.pi * k / sides
                P.append(p + (u * np.cos(t) + w * np.sin(t)) * r)
                W.append(ww)
        for k in range(sides):
            i, j = base + k, base + (k + 1) % sides
            T += [[i, j, j + sides], [i, j + sides, i + sides]]
    return Mesh(P, T, W) if T else None


def one_hot(n, *pairs):
    W = np.zeros((n, len(NAMES)))
    for bone, w in pairs:
        W[:, BI[bone]] += w
    return W


def grid(rows, cols, fn, closed=False):
    """rows x cols surface from fn(u, v) -> point"""
    P = np.array([[fn(c / (cols if closed else cols - 1), r / (rows - 1)) for c in range(cols)] for r in range(rows)]).reshape(-1, 3)
    T = []
    for r in range(rows - 1):
        for c in range(cols if closed else cols - 1):
            a, b = r * cols + c, r * cols + (c + 1) % cols
            T += [[a, a + cols, b + cols], [a, b + cols, b]]
    return P, np.array(T)


def thicken(P, T, t):
    N = vnormals(P, T)
    n = len(P)
    P2 = np.concatenate([P + N * t / 2, P - N * t / 2])
    T2 = np.concatenate([T, T[:, ::-1] + n])
    e = {}
    for tri in T:
        for k in range(3):
            a, b = int(tri[k]), int(tri[(k + 1) % 3])
            e[(a, b)] = e.get((a, b), 0) + 1
    rim = []
    for (a, b) in e:
        if (b, a) not in e:
            rim += [[b, a, a + n], [b, a + n, b + n]]
    return P2, np.concatenate([T2, np.array(rim).reshape(-1, 3)])


def boot_shape(m, body_P, off, kit):
    """pull the foot of a boot onto a smooth last (no toes) and add a sole"""
    for sign in (1, -1):
        foot = body_P[(body_P[:, 0] * sign > 0) & (body_P[:, 1] < .11)]
        z0, z1 = foot[:, 2].min(), foot[:, 2].max()
        zs = np.linspace(z0, z1, 16)
        rows = []
        for z in zs:
            sl = foot[np.abs(foot[:, 2] - z) < .022]
            rows.append([sl[:, 0].min(), sl[:, 0].max(), sl[:, 1].max()])
        rows = ndimage.uniform_filter1d(np.array(rows), 3, axis=0, mode='nearest')
        sel = (m.P[:, 0] * sign > 0) & (m.P[:, 1] < .10)
        p = m.P[sel]
        z = np.clip(p[:, 2], z0, z1)
        lo, hi, top = (np.interp(z, zs, rows[:, k]) for k in range(3))
        cx, hw, hh = (lo + hi) / 2, (hi - lo) / 2 + off * .8, np.maximum(top, .045) / 2 + off * .6
        dx, dy = (p[:, 0] - cx) / hw, (p[:, 1] - hh + .008) / hh
        L = (np.abs(dx) ** 3 + np.abs(dy) ** 3) ** (1 / 3) + 1e-6
        q = p.copy()
        q[:, 0] = cx + dx / L * hw
        q[:, 1] = np.maximum(hh - .008 + dy / L * hh, -.004)
        blend = smooth_step(.10, .065, p[:, 1])[:, None]
        blend = np.maximum(blend, smooth_step(.05, .11, p[:, 2] - z0)[:, None] * (p[:, 1:2] < .1))
        m.P[sel] = p * (1 - blend) + q * blend
        s = 'l' if sign > 0 else 'r'

        def fn(u, v):
            a = u * 2 * np.pi
            zz = (z0 + z1) / 2 - np.cos(a) * ((z1 - z0) / 2 + off)
            zc = np.clip(zz, z0 + .012, z1 - .012)
            a_, b_ = np.interp(zc, zs, rows[:, 0]), np.interp(zc, zs, rows[:, 1])
            x = (a_ + b_) / 2 + np.sin(a) * ((b_ - a_) / 2 + off * 1.1) / max(abs(np.sin(a)), 1e-6) ** .35 * abs(np.sin(a)) ** .35
            return [x, -.008 + v * .03, zz]

        P, T = grid(3, 28, fn, closed=True)
        W = one_hot(len(P), (f'foot_{s}', 1))
        W[P[:, 2] > z1 - .07] = one_hot(1, (f'ball_{s}', 1))[0]
        kit.put('leather', Mesh(P, T[:, ::-1], W))


# ---------- accessories ----------
class Kit:
    def __init__(self, b, fields, body_P, body_W):
        self.b, self.f, self.P = b, fields, b.P
        self.bp, self.bw = body_P, body_W
        self.parts = {}

    def put(self, slot, mesh):
        if mesh is not None:
            self.parts.setdefault(slot, []).append(mesh)

    def ring(self, y, n=40, pad=.012):
        """radius of the torso at height y, per angle"""
        sel = (np.abs(self.bp[:, 1] - y) < .035) & (self.bw[:, [BI[x] for x in NAMES if x.startswith(('spine', 'pelvis', 'thigh', 'neck', 'clav'))]].sum(1) > .6)
        p = self.bp[sel]
        cz = (p[:, 2].max() + p[:, 2].min()) / 2
        ang = np.arctan2(p[:, 0], p[:, 2] - cz)
        rad = np.hypot(p[:, 0], p[:, 2] - cz)
        a = np.linspace(-np.pi, np.pi, n, endpoint=False)
        r = np.array([rad[np.abs(np.angle(np.exp(1j * (ang - t)))) < .25].max(initial=.0) for t in a])
        r = np.where(r == 0, np.median(r[r > 0]), r)
        r = ndimage.uniform_filter1d(r, 3, mode='wrap') + pad
        return cz, a, r

    def hang(self, slot, y_top, length, from_deg, to_deg, flare=.35, pad=.03, taper=1.0, trim='trim', sway=1.0, ragged=0.0):
        """cloth panel hanging from the waist (angles: 0 = front, 180 = back)"""
        cz, a, r = self.ring(y_top, 72, pad)
        rad = lambda ang: np.interp(np.angle(np.exp(1j * ang)), a, r, period=2 * np.pi)
        mid = np.radians((from_deg + to_deg) / 2)
        half = np.radians((to_deg - from_deg) / 2)
        cols, rows = max(int((to_deg - from_deg) / 9), 4), 12

        def fn(u, v):
            ang = mid + (u * 2 - 1) * half * (1 - (1 - taper) * v)
            rr = rad(ang) + flare * v * length * (.55 + .45 * abs(np.cos(ang))) + np.sin(u * 17) * .008 * v
            drop = length * v * (1 - ragged * abs(np.sin(u * 23)) * (v > .9))
            return [np.sin(ang) * rr, y_top - drop, cz + np.cos(ang) * rr]

        P, T = grid(rows, cols, fn)
        v = np.repeat(np.linspace(0, 1, rows), cols)
        leg = smooth_step(.05, .7, v) * .85
        W = one_hot(len(P), ('pelvis', 1))
        side = smooth_step(-.08, .08, P[:, 0])
        W[:, BI['pelvis']] = 1 - leg
        W[:, BI['thigh_l']] = leg * side
        W[:, BI['thigh_r']] = leg * (1 - side)
        P2, T2 = thicken(P, T, .006)
        self.put(slot, Mesh(P2, T2, np.concatenate([W, W]), sway=np.concatenate([v, v]) ** 1.5 * sway))
        if trim:
            for line in ([(rows - 1, c) for c in range(cols)], [(k, 0) for k in range(rows)], [(k, cols - 1) for k in range(rows)]):
                idx = [k * cols + c for k, c in line]
                m = piping([(P[i], P[j], W[i], W[j]) for i, j in zip(idx, idx[1:])], .007)
                if m:
                    d, k = cKDTree(P).query(m.P)
                    m.sway = v[k] ** 1.5 * sway
                    self.put(trim, m)

    def cape(self, slot, length=1.15, width=1.0, trim='trim', ragged=.12):
        J = self.P
        top = J[BI['neck_01']] + [0, -.04, 0]
        half = abs(J[BI['upperarm_l']][0]) * width
        back = self.bp[(np.abs(self.bp[:, 0]) < .2) & (self.bp[:, 1] > J[BI['pelvis']][1] - .1) & (self.bp[:, 1] < top[1] - .05), 2].min()
        rows, cols = 18, 16

        def fn(u, v):
            x = (u * 2 - 1) * half * (.85 + .55 * v)
            z = (top[2] - .1) * (1 - smooth_step(0, .2, v)) + (back - .06) * smooth_step(0, .2, v) - .16 * v * v + .03 * np.sin(u * 14) * v + .07 * (u * 2 - 1) ** 2 * (1 - v)
            drop = length * v * (1 - ragged * abs(np.sin(u * 19)) * (v > .9))
            return [x, top[1] - drop - .02 * (u * 2 - 1) ** 2, z]

        P, T = grid(rows, cols, fn)
        v = np.repeat(np.linspace(0, 1, rows), cols)
        low = smooth_step(.15, .75, v)
        W = one_hot(len(P), ('spine_03', 1))
        W[:, BI['spine_03']] = 1 - low
        W[:, BI['pelvis']] = low
        P2, T2 = thicken(P, T, .007)
        self.put(slot, Mesh(P2, T2, np.concatenate([W, W]), sway=np.concatenate([v, v]) * 1.3))

    def pauldron(self, slot, side, size=1.0, layers=3, spike=0.0, trim='trim'):
        s = 'l' if side > 0 else 'r'
        sh, el = self.P[BI[f'upperarm_{s}']], self.P[BI[f'lowerarm_{s}']]
        axis = normalize(el - sh)
        up = normalize(np.array([0, 1, 0]) - axis * axis[1])
        fwd = np.cross(axis, up)
        for k in range(layers):
            rad = .105 * size * (1 - k * .1)
            c = sh + axis * (.005 + k * .045 * size) + up * (.012 - k * .006)

            def fn(u, v, rad=rad, c=c):
                th = (u - .5) * np.pi * 1.35
                ph = (v - .5) * np.pi * .75
                return c + axis * np.sin(ph) * rad * .8 + (up * np.cos(th) + fwd * np.sin(th)) * np.cos(ph) * rad * (1 + .12 * (v > .99))

            P, T = grid(7, 12, fn)
            P2, T2 = thicken(P, T, .01)
            self.put(slot, Mesh(P2, T2, one_hot(len(P2), (f'upperarm_{s}', .75), (f'clavicle_{s}', .25))))
            if trim:
                last = [6 * 12 + c2 for c2 in range(12)]
                W = one_hot(len(P), (f'upperarm_{s}', .75), (f'clavicle_{s}', .25))
                self.put(trim, piping([(P[i], P[j], W[i], W[j]) for i, j in zip(last, last[1:])], .007))
        if spike:
            base = sh + up * .1 * size
            tip = base + normalize(up + axis * .35) * spike
            self.cone(slot, base, tip, .035 * size, ((f'upperarm_{s}', .75), (f'clavicle_{s}', .25)))

    def cone(self, slot, base, tip, r, weights, sides=8):
        d = normalize(tip - base)
        u = normalize(np.cross(d, [0, 0, 1]))
        w = np.cross(d, u)
        P, T = grid(5, sides, lambda a, v: base + (tip - base) * v + (u * np.cos(a * 2 * np.pi) + w * np.sin(a * 2 * np.pi)) * r * (1 - v * .96), closed=True)
        self.put(slot, Mesh(P, T[:, ::-1], one_hot(len(P), *weights)))

    def box(self, slot, c, half, weights, bevel=.3):
        c = np.asarray(c, float)

        def fn(u, v):
            th, ph = u * 2 * np.pi, (v - .5) * np.pi
            p = np.array([np.cos(ph) * np.sin(th), np.sin(ph), np.cos(ph) * np.cos(th)])
            return c + np.sign(p) * np.abs(p) ** bevel * half

        P, T = grid(9, 20, fn, closed=True)
        self.put(slot, Mesh(P, T[:, ::-1], one_hot(len(P), *weights)))

    def belt(self, slot, h, height=.075, pad=.028, buckle='metal', tails=0, tail_slot=None):
        y = self.b.P[BI['pelvis']][1] + h * (self.b.P[BI['neck_01']][1] - self.b.P[BI['pelvis']][1])
        cz, a, r = self.ring(y, 48, pad)
        P, T = grid(4, 48, lambda u, v: (lambda ang, rr: [np.sin(ang) * rr, y + height / 2 - height * v, cz + np.cos(ang) * rr])(
            -np.pi + u * 2 * np.pi, np.interp(-np.pi + u * 2 * np.pi, a, r, period=2 * np.pi) + (.006 if 0 < v < 1 else 0)), closed=True)
        self.put(slot, Mesh(P, T, one_hot(len(P), ('pelvis', .55), ('spine_01', .45))))
        front = np.interp(0, a, r)
        if buckle:
            self.box(buckle, [0, y, cz + front + .012], [.034, height * .42, .012], (('pelvis', .55), ('spine_01', .45)), .25)
        for k in range(tails):
            x = -.07 - k * .06
            L = .34 + k * .08

            def fn(u, v, x=x, L=L, k=k):
                return [x + (u - .5) * .06 * (1 - .35 * v) - .03 * v, y - L * v, cz + front + .02 + k * .006 + .05 * v]

            P, T = grid(8, 3, fn)
            v = np.repeat(np.linspace(0, 1, 8), 3)
            W = one_hot(len(P), ('pelvis', 1))
            W[:, BI['pelvis']] = 1 - v * .7
            W[:, BI['thigh_r']] = v * .7
            P2, T2 = thicken(P, T, .006)
            self.put(tail_slot or slot, Mesh(P2, T2, np.concatenate([W, W]), sway=np.concatenate([v, v])))

    def strap(self, slot, side, width=.035):
        """leather strap crossing the chest and back"""
        f = self.f
        line = (f.h - .25) / .75 - (side * f.x / (abs(f.J['upperarm_l'][0]) * 1.6) + .5)
        field = np.minimum(width - np.abs(line) * .28, np.minimum(f.h - .25, 1.02 - f.h) * .3)
        field = np.where((f.arm_w < .45) & (f.headw < .5), field, -.1)
        m, _ = shell(self.bp, self.tris, self.bw, field, .032, smooth=2)
        self.put(slot, m)

    def collar(self, slot, height=.07, spread=.02, gap=40, trim='trim'):
        J = self.P
        y = J[BI['neck_01']][1] - .005
        sel = np.abs(self.bp[:, 1] - (y + .03)) < .02
        p = self.bp[sel & (np.abs(self.bp[:, 0]) < .1)]
        cz = (p[:, 2].max() + p[:, 2].min()) / 2
        rx, rz = np.abs(p[:, 0]).max() + .022, (p[:, 2].max() - p[:, 2].min()) / 2 + .022

        def fn(u, v):
            ang = np.radians(gap / 2 + u * (360 - gap))
            k = 1 + spread / .08 * v
            return [np.sin(ang) * rx * k * (1.25 - .25 * v), y - .03 + (height + .03) * v, cz + np.cos(ang) * rz * k * (1.2 - .2 * v)]

        P, T = grid(5, 28, fn)
        W = one_hot(len(P), ('neck_01', .25), ('spine_03', .75))
        P2, T2 = thicken(P, T, .008)
        self.put(slot, Mesh(P2, T2, np.concatenate([W, W])))
        if trim:
            top = [4 * 28 + c for c in range(28)]
            self.put(trim, piping([(P[i], P[j], W[i], W[j]) for i, j in zip(top, top[1:])], .006))

    def sword(self, hand='r', length=.95, curve=.05, blade='metal', glow='glow'):
        """held blade, aligned with the closed fist"""
        J = self.P
        h = J[BI[f'hand_{hand}']]
        m = J[BI[f'middle_01_{hand}']]
        across = normalize(J[BI[f'index_01_{hand}']] - J[BI[f'pinky_01_{hand}']])
        grip = h + (m - h) * .7
        d = across
        side = normalize(np.cross(d, m - h))
        thick = np.cross(d, side)
        weights = ((f'hand_{hand}', 1),)

        def tube(slot, a, b_, r, n=10):
            P, T = grid(3, n, lambda u, v: a + (b_ - a) * v + (side * np.cos(u * 2 * np.pi) + thick * np.sin(u * 2 * np.pi)) * r, closed=True)
            self.put(slot, Mesh(P, T[:, ::-1], one_hot(len(P), *weights)))

        tube('leather', grip - d * .11, grip + d * .07, .018)
        tube(blade, grip - d * .135, grip - d * .11, .026)
        self.box(blade, grip + d * .082, [.02, .02, .02], weights)
        tube(blade, grip + d * .082 - side * .06, grip + d * .082 + side * .06, .012)
        start = grip + d * .09

        def fn(u, v):
            a = u * 2 * np.pi
            w = .028 * (1 - smooth_step(.82, 1, v) * .97)
            bend = side * curve * v * v
            return start + d * length * v + bend + side * np.cos(a) * w + thick * np.sin(a) * .006 * (1 - v * .5)

        P, T = grid(16, 6, fn, closed=True)
        self.put(blade, Mesh(P, T[:, ::-1], one_hot(len(P), *weights)))
        P, T = grid(14, 4, lambda u, v: fn(.75, .02 + v * .82) + side * (u - .5) * .008 + thick * .0012)
        P2, T2 = thicken(P, T, .0125)
        self.put(glow, Mesh(P2, T2, one_hot(len(P2), *weights)))


# ---------- hair ----------
def scalp_field(b, F, style):
    J = b.joint_shaped
    head = b.shaped[:BODY_N]
    eye = (J_eye := b.shaped[GROUPS['helper-l-eye']].mean(0))[1]
    top = head[:, 1].max()
    H = top - eye
    m = F.Wfull_head > .6
    z = head[:, 2] - (head[m, 2].max() + head[m, 2].min()) / 2
    ang = np.degrees(np.abs(np.arctan2(head[:, 0], z)))
    recede = {'receding': .16, 'slick': .03}.get(style, 0)
    line = np.interp(ang, [0, 35, 60, 80, 100, 130, 180], [.6 + recede, .63 + recede, .36, .18, .1, -.32, -.45])
    return np.where((F.headw > .5) & (np.abs(head[:, 0]) < .13), (head[:, 1] - eye) - line * H, -.1), eye, H


def hair(b, F, kit, d, rng):
    """flattened tapered locks grown from the scalp, kept outside the skull"""
    style = d['hair']
    body_P, body_W, tris = kit.bp, kit.bw, kit.tris
    shaped_scalp, eye_s, H = scalp_field(b, F, style)
    N = vnormals(body_P, tris)
    head_i = BI['Head']
    if style != 'bald':
        cap_off = {'buzz': .004, 'crop': .006}.get(style, .007)
        field = shaped_scalp
        if style == 'mohawk':
            field = shaped_scalp
        m, _ = shell(body_P, tris, body_W, field, cap_off, smooth=1, rim=False)
        kit.put('haircap', m)
    hv = body_P[(body_W[:, head_i] > .8)]
    c = np.array([0, (hv[:, 1].max() + hv[:, 1].min()) / 2 + .015, (hv[:, 2].max() + hv[:, 2].min()) / 2 - .004])
    rx, rz = np.abs(hv[:, 0]).max() * .9, (hv[:, 2].max() - hv[:, 2].min()) / 2 * .93
    ry = hv[:, 1].max() - c[1]
    radii = np.array([rx, ry, rz])
    P_all, T_all, W_all, S_all, C_all = [], [], [], [], []

    def outside(p, pad):
        q = (p - c) / (radii + pad)
        L = np.linalg.norm(q)
        if L < 1:
            p = c + (p - c) / (L + 1e-9)
        return p

    def lock(pts, width, normal, sway0=0.0, sway1=0.0, shade=1.0):
        width *= .72
        n = len(pts)
        base = len(P_all)
        for i, p in enumerate(pts):
            t = i / (n - 1)
            tang = normalize(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)])
            nn = normalize(p - c) if normal is None else normal
            side = normalize(np.cross(tang, nn))
            up = np.cross(side, tang)
            w = width * (1 - t ** 2 * .93)
            for k, q in enumerate((p + side * w, p + up * w * .45, p - side * w, p - up * w * .2)):
                P_all.append(q)
                chest = float(smooth_step(c[1] - ry * 1.1, c[1] - ry * 2.6, q[1]))
                ww = np.zeros(len(NAMES))
                ww[head_i] = 1 - chest
                ww[BI['spine_03']] = chest
                W_all.append(ww)
                S_all.append(sway0 + (sway1 - sway0) * t)
                C_all.append(shade * (.75 + .25 * t + (.12 if k == 1 else 0)))
        for i in range(n - 1):
            for k in range(4):
                a, bb = base + i * 4 + k, base + i * 4 + (k + 1) % 4
                T_all.extend([[a, bb, bb + 4], [a, bb + 4, a + 4]])

    # roots sampled over the scalp
    field = shaped_scalp
    inside = field[tris].mean(1) > .004
    tt = tris[inside]
    area = np.linalg.norm(np.cross(body_P[tt[:, 1]] - body_P[tt[:, 0]], body_P[tt[:, 2]] - body_P[tt[:, 0]]), axis=1)

    def roots(n):
        pick = rng.choice(len(tt), n, p=area / area.sum())
        u, v = rng.random(n), rng.random(n)
        flip = u + v > 1
        u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
        A, B, C = body_P[tt[pick, 0]], body_P[tt[pick, 1]], body_P[tt[pick, 2]]
        return A + (B - A) * u[:, None] + (C - A) * v[:, None], N[tt[pick, 0]]

    def grow(p, n, dirv, length, segs, lift, grav=0.0, wave=0.0, pad=.008):
        pts = [p + n * .004]
        d_ = normalize(dirv + n * lift)
        step = length / segs
        ph = rng.random() * 6
        for i in range(segs):
            d_ = normalize(d_ + np.array([0, -grav * step * 14, 0]) - n * lift * .5 / segs)
            q = pts[-1] + d_ * step
            if wave:
                q = q + np.array([np.cos(ph + i * 1.8), 0, np.sin(ph + i * 1.8)]) * wave
            pts.append(outside(q, pad))
        return np.array(pts)

    vol = d.get('volume', 1.0)
    if style in ('swept', 'slick', 'receding'):
        for p, n in zip(*roots(1100)):
            dv = normalize(np.array([p[0] * 1.2, -.35, -1]))
            lock(grow(p, n, dv, .08 * vol * (.7 + rng.random() * .6), 5, .38 if style == 'swept' else .1, .25, pad=.006 + rng.random() * .012 * vol), .0062, None, shade=.85 + rng.random() * .3)
    elif style == 'crop':
        for p, n in zip(*roots(1000)):
            front = smooth_step(c[2], c[2] + rz, p[2])
            top = smooth_step(c[1] + ry * .45, c[1] + ry * .8, p[1])
            dv = normalize(np.array([p[0] * .5, .1, .5 + front * .2]))
            lock(grow(p, n, dv, .018 + .022 * top, 3, .7, pad=.004), .005, None, shade=.8 + rng.random() * .4)
    elif style == 'wild':
        for p, n in zip(*roots(700)):
            dv = normalize(np.array([p[0] * 2 + rng.normal() * .4, (p[1] - c[1]) * 2 - .2, -.7 + rng.normal() * .4]))
            lock(grow(p, n, dv, .09 * vol * (.6 + rng.random()), 4, .8, .35, pad=.014), .01, None, 0, .25, .8 + rng.random() * .4)
    elif style in ('long', 'wavy', 'curtains'):
        short = style == 'curtains'
        for p, n in zip(*roots(850)):
            sx = np.sign(p[0] - c[0]) or 1
            back = p[2] < c[2] + rz * .35
            dv = normalize(np.array([sx * .5, -.5, -1.0 if back else -.55]))
            L = (.11 if short else .34) * vol * (.8 + rng.random() * .4) * (1 if back else .7)
            pts = grow(p, n, dv, L, 7, .18, .55, .006 if style == 'wavy' else 0, pad=.01 + rng.random() * .014)
            lock(pts, .01, None, 0, 0 if short else .8, .85 + rng.random() * .3)
    elif style in ('tail', 'knot'):
        tie = c + (np.array([0, ry * .45, -rz * 1.08]) if style == 'tail' else np.array([0, ry * 1.1, -rz * .25]))
        for p, n in zip(*roots(720)):
            pts = [p + n * .005]
            for i in range(1, 6):
                t = i / 5
                pts.append(outside(p * (1 - t) + tie * t + n * .012 * np.sin(t * np.pi), .005 + rng.random() * .008))
            lock(np.array(pts), .008, None, shade=.85 + rng.random() * .3)
        if style == 'tail':
            for i in range(110):
                q = tie + rng.normal(0, .014, 3)
                pts = [q]
                dv = normalize(np.array([rng.normal() * .2, .15, -1]))
                for k in range(8):
                    dv = normalize(dv + np.array([0, -.42, 0]))
                    pts.append(outside(pts[-1] + dv * .05 * vol * (.8 + rng.random() * .3), .03))
                lock(np.array(pts), .009, np.array([0, .3, -1.0]), .05, 1.0, .85 + rng.random() * .3)
        else:
            knot = tie + [0, .035, -.01]
            for i in range(150):
                a0 = rng.random() * 6.28
                tilt = rng.normal(0, .5)
                r = .03 + rng.random() * .012
                pts = np.array([knot + np.array([np.cos(a0 + k * .55) * r, np.sin(tilt + k * .2) * r * .7, np.sin(a0 + k * .55) * r]) for k in range(7)])
                lock(pts, .007, None, shade=.85 + rng.random() * .3)
    elif style == 'mohawk':
        for p, n in zip(*roots(1900)):
            if abs(p[0]) > .028:
                continue
            dv = normalize(np.array([0, 1, -.55]))
            front = smooth_step(c[2] - rz, c[2] + rz, p[2])
            lock(grow(p, n, dv, (.05 + .075 * front) * vol * (.8 + rng.random() * .4), 4, .6, .12), .01, np.array([1.0, 0, 0]), 0, .2, .85 + rng.random() * .3)
    elif style == 'undercut':
        for p, n in zip(*roots(1300)):
            if p[1] < c[1] + ry * .55:
                continue
            dv = normalize(np.array([1.0, .15, -.35]))
            lock(grow(p, n, dv, .1 * vol * (.7 + rng.random() * .5), 5, .5, .5), .01, None, 0, .2, .85 + rng.random() * .3)
    elif style == 'braids':
        for x in np.linspace(-.8, .8, 9):
            for j, (start_y, start_z) in enumerate([(.82, .7)]):
                p0 = c + np.array([x * rx * .75, ry * start_y * (1 - x * x * .35), rz * start_z * (1 - x * x * .4)])
                pts = [outside(p0, .008)]
                for i in range(1, 22):
                    t = i / 21
                    ang = .9 + t * 2.5
                    q = c + np.array([x * rx * (.8 + .25 * t), np.sin(ang) * ry * 1.05, np.cos(ang) * rz * 1.08])
                    if t > .62:
                        q = pts[-1] + np.array([x * .004, -.026, -.006])
                    q = q + np.array([np.cos(i * 1.9) * .0045, np.sin(i * 1.9) * .0045, 0])
                    pts.append(outside(q, .009))
                lock(np.array(pts), .012, None, 0, .5, .8 + rng.random() * .4)

    # beard and moustache
    beard = d.get('beard')
    if beard:
        lipv = F.lip_center
        sel = (F.headw > .5) & (b.shaped[:BODY_N, 2] > lipv[2] - .06)
        yy = b.shaped[:BODY_N, 1] - lipv[1]
        xx = np.abs(b.shaped[:BODY_N, 0])
        chin = sel & (yy < -.012) & (yy > -.065) & (xx < .06 + np.minimum(yy + .04, 0) * -.2)
        stache = sel & (yy > .006) & (yy < .022) & (xx < .032) & (b.shaped[:BODY_N, 2] > lipv[2] - .02)
        L = {'short': .012, 'full': .035, 'long': .09}[beard]
        for region, count, length in ((chin, {'short': 300, 'full': 330, 'long': 360}[beard], L), (stache, 70, min(L, .022))):
            t2 = tris[region[tris].sum(1) >= 2]
            if not len(t2):
                continue
            for i in rng.choice(len(t2), count):
                u, v = rng.random(2)
                if u + v > 1:
                    u, v = 1 - u, 1 - v
                A, B, C = body_P[t2[i]]
                p, n = A + (B - A) * u + (C - A) * v, N[t2[i, 0]]
                dv = normalize(n * .35 + np.array([np.sign(p[0]) * (.6 if region is stache else 0), -1, 0]))
                pts = np.array([p + n * .002, p + n * .004 + dv * length * .5, p + n * .003 + dv * length * (.8 + rng.random() * .4)])
                lock(pts, .004 if beard == 'short' else .006, n, 0, .2 if beard == 'long' else 0, .75 + rng.random() * .3)

    if T_all:
        kit.put('hair', Mesh(P_all, T_all, W_all, sway=np.array(S_all), color=np.repeat(np.array(C_all)[:, None], 3, 1)))


# ---------- eyes ----------
def eyes(b, kit, d):
    for s in 'lr':
        g = b.v[GROUPS[f'helper-{s}-eye']]
        c = (g.max(0) + g.min(0)) / 2
        r = (g.max(0) - g.min(0))[[0, 1]].max() / 2

        def fn(u, v):
            th, ph = u * 2 * np.pi, v * np.pi
            return c + r * np.array([np.sin(ph) * np.cos(th), np.sin(ph) * np.sin(th), np.cos(ph)])

        P, T = grid(24, 24, fn, closed=True)
        ph = np.repeat(np.linspace(0, 1, 24), 24) * np.pi
        iris = np.array(d['eye'], float) / 255
        col = np.where(ph[:, None] < .16, [.01, .01, .01], np.where(ph[:, None] < .5, iris, [.62, .58, .55]))
        col[(ph > .42) & (ph < .5)] = iris * .35
        kit.put('eye', Mesh(P, T, one_hot(len(P), ('Head', 1)), color=col))

# ---------- skin textures ----------
def noise3(p, freq, seed=0):
    q = p * freq
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)

    def h(o):
        k = i + o
        n = (k[:, 0] * 374761393 + k[:, 1] * 668265263 + k[:, 2] * 2147483647 + seed * 1274126177) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
        return (n & 0xffff) / 65535.0

    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                r = r + w * h(np.array([dx, dy, dz]))
    return r


def rasterize(uv, tris_uv, size):
    """texel -> (triangle, barycentric)"""
    tri = -np.ones((size, size), int)
    bary = np.zeros((size, size, 3))
    pts = uv[tris_uv] * [size, -size] + [0, size]
    for t, (a, b_, c) in enumerate(pts):
        x0, y0 = np.floor(np.minimum(np.minimum(a, b_), c)).astype(int) - 1
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b_), c)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, size), min(y1, size)
        if x1 <= x0 or y1 <= y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        d = (b_[1] - c[1]) * (a[0] - c[0]) + (c[0] - b_[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        l0 = ((b_[1] - c[1]) * (xs - c[0]) + (c[0] - b_[0]) * (ys - c[1])) / d
        l1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        l2 = 1 - l0 - l1
        m = (l0 >= -.02) & (l1 >= -.02) & (l2 >= -.02)
        sub = tri[y0:y1, x0:x1]
        sub[m] = t
        bary[y0:y1, x0:x1][m] = np.stack([l0, l1, l2], -1)[m]
    return tri, bary


_raster = {}


def mask(name, size):
    im = Image.open(f'{MH}/textures/mpfb_{name}.jpg').convert('L').resize((size, size), Image.LANCZOS)
    return np.asarray(im, float) / 255


def bake_skin(b, F, d, tris, uvt, size=1024):
    if size not in _raster:
        _raster[size] = rasterize(VT, uvt, size)
    tri, bary = _raster[size]
    on = tri >= 0
    ids = tris[tri[on]]
    p = (b.shaped[ids] * bary[on][:, :, None]).sum(1)
    field = lambda a: (a[ids] * bary[on]).sum(1)
    headw, arm_t, arm_w = field(F.headw), field(F.arm_t), field(F.arm_w)
    rng_seed = sum(map(ord, d['id']))
    base = np.array(d['skin'], float)
    col = np.tile(base, (len(p), 1))
    n1, n2, n3 = noise3(p, 18, rng_seed), noise3(p, 70, rng_seed + 1), noise3(p, 320, rng_seed + 2)
    col *= (1 + (n1 - .5) * .13 + (n2 - .5) * .09 + (n3 - .5) * .11)[:, None]
    col += ((noise3(p, 40, rng_seed + 3) - .5) * 16)[:, None] * np.array([1.0, -.2, -.3])

    eyel = b.shaped[GROUPS['helper-l-eye']].mean(0)
    eyer = b.shaped[GROUPS['helper-r-eye']].mean(0)
    lip = F.lip_center

    def blob(c, r):
        return np.exp(-(((p - c) / r) ** 2).sum(1))

    red = np.zeros(len(p))
    red += blob(lip + [0, .028, .018], np.array([.018, .016, .025])) * .6
    for sx in (1, -1):
        red += blob(eyel * [sx, 1, 1] + [0, -.035, 0], np.array([.026, .022, .05])) * .5
    red += np.where(arm_w > .5, np.clip(1 - np.abs(arm_t - 2.45) * 4, 0, 1), 0) * .5
    col += red[:, None] * np.array([14., -12, -12])

    tex_mask = lambda n: mask(n, size)[on]
    ears = tex_mask('ears')
    col += ears[:, None] * np.array([12., -8, -8])
    lips = tex_mask('lips')
    lipc = base * np.array([.86, .6, .6]) + np.array([14, 0, 0])
    col = col * (1 - lips[:, None] * .85) + lipc * lips[:, None] * .85

    height = n3 * .35 + n2 * .25
    height = height - np.clip(noise3(p, 650, 9) - .7, 0, 1) * .8
    height = height + lips * np.sin(p[:, 0] * 2300) * .12

    front = p[:, 2] > lip[2] - .055
    # eye sockets
    for e in (eyel, eyer):
        lid = blob(e + [0, .001, .012], np.array([.019, .012, .03]))
        col *= (1 - lid * .2)[:, None]
        rr = np.linalg.norm((p - (e + [0, 0, .013])) / [1.0, .55, 1.0], axis=1)
        col *= (1 - np.exp(-((rr - .0115) / .0022) ** 2) * .38 * (p[:, 1] > e[1]))[:, None]
    # eyebrows
    brow = np.zeros(len(p))
    for e, sx in ((eyel, 1), (eyer, -1)):
        u = (p[:, 0] - e[0]) * sx
        arch = d.get('brow_arch', .004)
        line = e[1] + d.get('brow_y', .022) - ((u - .006) / .028) ** 2 * arch + u * d.get('brow_tilt', .12)
        thick = d.get('brow', .0048) * np.clip(1.25 - (u + .012) / .055, .35, 1)
        m = np.clip(1.3 - np.abs(p[:, 1] - line) / thick, 0, 1) * np.clip((u + .022) * 180, 0, 1) * np.clip((.031 - u) * 140, 0, 1)
        brow = np.maximum(brow, m * front)
    strands = noise3(p * [1, .35, 1], 900, 5)
    brow = np.clip(brow * (.45 + strands * 1.2), 0, 1)
    hairc = np.array(d['brow_color'] if 'brow_color' in d else d['hair_color'], float) * .7
    col = col * (1 - brow[:, None] * .92) + hairc * brow[:, None] * .92
    height = height + brow * strands * .5

    # stubble / beard shadow
    stub = d.get('stubble', 0) + (.55 if d.get('beard') else 0)
    if stub:
        yy, xx = p[:, 1] - lip[1], np.abs(p[:, 0])
        jaw = np.clip((.012 - yy) * 80, 0, 1) * np.clip((yy + .075) * 60, 0, 1)
        side = np.clip((.02 - yy + np.clip(xx - .04, 0, 1) * 1.1) * 60, 0, 1) * np.clip((yy + .06) * 60, 0, 1)
        stache = np.clip(1 - np.abs(yy - .014) / .012, 0, 1) * (xx < .034)
        region = np.clip(np.maximum(np.maximum(jaw, side * (xx > .03)), stache), 0, 1) * (headw > .5) * (p[:, 2] > lip[2] - .085) * (1 - lips)
        dots = np.clip((noise3(p, 750, 11) - .35) * 2.2, 0, 1)
        k = np.clip(region * stub * (.3 + dots * .75), 0, .8)
        col = col * (1 - k[:, None]) + (hairc * .6 + base * .2) * k[:, None]
    # hair roots under the cap
    if d['hair'] != 'bald':
        sf = field(F.scalp)
        k = np.clip(sf * 90 + .5, 0, 1) * (.9 if d['hair'] not in ('mohawk', 'undercut') else .55)
        col = col * (1 - k[:, None]) + (np.array(d['hair_color'], float) * .65) * k[:, None]
    # age lines
    age = d['body'].get('age', 0)
    if age > .15:
        for k_, yoff in enumerate((.052, .064, .075)):
            line = np.exp(-((p[:, 1] - (eyel[1] + yoff) - np.sin(p[:, 0] * 70 + k_) * .0022) / .0014) ** 2)
            line *= front * (np.abs(p[:, 0]) < .045)
            height = height - line * age * 1.6
            col *= (1 - line * age * .2)[:, None]
    for (x, y, L, ang) in d.get('scars', []):
        c = np.array([x, eyel[1] + y])
        a = np.radians(ang)
        rel = p[:, :2] - c
        along = rel @ [np.cos(a), np.sin(a)]
        across = rel @ [-np.sin(a), np.cos(a)]
        s = np.exp(-(across / .0017) ** 2) * np.clip((L / 2 - np.abs(along)) * 200, 0, 1) * front
        col = col * (1 - s[:, None] * .6) + (base * .7 + np.array([80, 30, 30])) * s[:, None] * .6
        height = height + s * .9
    for mark in d.get('marks', []):  # original painted markings
        x, y, hw, hh, color = mark
        for sx in (1, -1):
            s = np.clip(1.5 - ((p[:, 0] - x * sx) / hw) ** 4 - ((p[:, 1] - eyel[1] - y - (p[:, 0] * sx - x) * .5) / hh) ** 4, 0, 1) * front
            col = col * (1 - s[:, None] * .85) + np.array(color, float) * s[:, None] * .85

    img = np.zeros((size, size, 3))
    hm = np.zeros((size, size))
    img[on] = np.clip(col, 0, 255)
    hm[on] = height
    _, near = ndimage.distance_transform_edt(~on, return_indices=True)
    img, hm = img[near[0], near[1]], hm[near[0], near[1]]
    gy, gx = np.gradient(hm)
    nm = normalize(np.stack([-gx * 1.3, gy * 1.3, np.ones_like(gx)], -1))
    alb = Image.fromarray(img.astype(np.uint8))
    nrm = Image.fromarray(((nm * .5 + .5) * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS)
    out = []
    for im, q in ((alb, 86), (nrm, 86)):
        buf = io.BytesIO()
        im.save(buf, 'JPEG', quality=q)
        out.append(buf.getvalue())
    return out


# ---------- ambient occlusion ----------
def occlusion(P, N, allP, tree):
    r = .055
    out = np.ones(len(P))
    d, idx = tree.query(P, k=40, distance_upper_bound=r)
    valid = idx < len(allP)
    q = allP[np.where(valid, idx, 0)] - P[:, None]
    L = np.linalg.norm(q, axis=2) + 1e-9
    above = np.clip((q * N[:, None]).sum(2) / L - .15, 0, 1) * np.clip(1 - L / r, 0, 1) * valid
    out = 1 - np.clip(above.sum(1) / 5.5, 0, .55)
    return out


# ---------- glTF ----------
def write_glb(path, slots, images, meta):
    chunks, views, accessors = [], [], []
    offset = [0]

    def view(data, target=None):
        pad = (4 - len(data) % 4) % 4
        v = {'buffer': 0, 'byteOffset': offset[0], 'byteLength': len(data)}
        if target:
            v['target'] = target
        chunks.append(data + b'\0' * pad)
        offset[0] += len(data) + pad
        views.append(v)
        return len(views) - 1

    def acc(a, ctype, typ, target=34962, normalized=False, minmax=False):
        a = np.ascontiguousarray(a)
        d = {'bufferView': view(a.tobytes(), target), 'componentType': ctype, 'count': len(a), 'type': typ}
        if normalized:
            d['normalized'] = True
        if minmax:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        accessors.append(d)
        return len(accessors) - 1

    nodes = []
    Pn = meta['P']
    for i, n in enumerate(NAMES):
        p = PARENT[i]
        t = Pn[i] if p < 0 else QR[p].T @ (Pn[i] - Pn[p])
        nodes.append({'name': n, 'translation': [float(x) for x in t], 'rotation': [float(x) for x in LOCAL_Q[i]]})
    for i in range(len(NAMES)):
        kids = [k for k in range(len(NAMES)) if PARENT[k] == i]
        if kids:
            nodes[i]['children'] = kids
    ibm = []
    for i in range(len(NAMES)):
        M = np.eye(4)
        M[:3, :3] = QR[i].T
        M[:3, 3] = -QR[i].T @ Pn[i]
        ibm.append(M.T.ravel())
    ibm_acc = acc(np.array(ibm, np.float32), 5126, 'MAT4', None)
    meshes, materials, mesh_nodes = [], [], []
    mats = {}
    for slot, m in slots.items():
        mat = {'name': slot, 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .7}}
        if slot == 'skin':
            mat['pbrMetallicRoughness']['baseColorTexture'] = {'index': 0}
            mat['normalTexture'] = {'index': 1}
        materials.append(mat)
        N = m['N']
        idx = np.argsort(-m['W'], 1)[:, :4]
        wt = np.take_along_axis(m['W'], idx, 1)
        wt = wt / wt.sum(1, keepdims=True)
        w8 = np.round(wt * 255).astype(int)
        w8[:, 0] += 255 - w8.sum(1)
        col = np.concatenate([m['color'], m['sway'][:, None]], 1)
        attrs = {
            'POSITION': acc(m['P'].astype(np.float32), 5126, 'VEC3', minmax=True),
            'NORMAL': acc(np.concatenate([np.round(N * 127), np.zeros((len(N), 1))], 1).astype(np.int8), 5120, 'VEC3', normalized=True),
            'TEXCOORD_0': acc(m['uv'].astype(np.float32), 5126, 'VEC2'),
            'COLOR_0': acc(np.round(np.clip(col, 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', normalized=True),
            'JOINTS_0': acc(idx.astype(np.uint8), 5121, 'VEC4'),
            'WEIGHTS_0': acc(w8.astype(np.uint8), 5121, 'VEC4', normalized=True),
        }
        # int8 normals need a 4-byte stride
        views[accessors[attrs['NORMAL']]['bufferView']]['byteStride'] = 4
        tri = m['tris'].ravel()
        big = len(m['P']) > 65535
        ind = acc(tri.astype(np.uint32 if big else np.uint16), 5125 if big else 5123, 'SCALAR', 34963)
        meshes.append({'name': slot, 'primitives': [{'attributes': attrs, 'indices': ind, 'material': len(materials) - 1}]})
        mesh_nodes.append(len(nodes))
        nodes.append({'name': slot, 'mesh': len(meshes) - 1, 'skin': 0})
    imgs = [{'bufferView': view(d), 'mimeType': 'image/jpeg'} for d in images]
    nodes.append({'name': 'Armature', 'children': [NAMES.index('root')] + mesh_nodes})
    g = {'asset': {'version': '2.0', 'generator': 'apex-duel fighter builder', 'copyright': 'CC0 base mesh: MakeHuman / MPFB'},
         'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
         'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes, 'materials': materials,
         'skins': [{'joints': list(range(len(NAMES))), 'inverseBindMatrices': ibm_acc}],
         'textures': [{'source': 0}, {'source': 1}], 'images': imgs, 'accessors': accessors, 'bufferViews': views,
         'buffers': [{'byteLength': offset[0]}]}
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * ((4 - len(js) % 4) % 4)
    bin_ = b''.join(chunks)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bin_)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(bin_), 0x004E4942) + bin_)


# ---------- assembly ----------
def build(d):
    rng = np.random.default_rng(sum(map(ord, d['id'])) * 7)
    b = Body(d['body'])
    tris, uvt = body_surface(b)
    body_P, body_W = b.v[:BODY_N], b.Wfull[:BODY_N]
    F = Fields(b)
    F.Wfull_head = b.Wfull[:BODY_N, BI['Head']]
    lm = mask('lips', 1024)
    uvv = np.zeros((BODY_N, 2))
    uvv[tris.ravel()] = VT[uvt.ravel()]
    px = np.clip((uvv * [1024, -1024] + [0, 1024]).astype(int), 0, 1023)
    lipsel = lm[px[:, 1], px[:, 0]] > .6
    F.lip_center = b.shaped[:BODY_N][lipsel & (np.abs(b.shaped[:BODY_N, 0]) < .03)].mean(0)
    F.scalp = scalp_field(b, F, d['hair'])[0]
    kit = Kit(b, F, body_P, body_W)
    kit.tris = tris
    covered = np.zeros(BODY_N, bool)

    for g in d['wear']:
        kind, slot = g['kind'], g['slot']
        if kind in ('torso', 'legs', 'arms', 'band', 'patch'):
            args = {k: v for k, v in g.items() if k not in ('kind', 'slot', 'off', 'smooth', 'trim', 'flare', 'hide')}
            field = getattr(F, kind)(**args)
            off = np.full(BODY_N, g.get('off', .012))
            if 'flare' in g:  # loose cloth below the knee / towards the wrist
                lo, hi, amount = g['flare']
                t = F.arm_t if kind == 'arms' else F.leg_t
                off = off + amount * smooth_step(lo, hi, t) * (F.leg_w > .5 if kind == 'legs' else 1)
            m, edges = shell(body_P, tris, body_W, field, off, g.get('smooth', 3))
            if m is not None and kind == 'legs' and g.get('end', 0) > 3:
                boot_shape(m, body_P, off[0], kit)
            kit.put(slot, m)
            if g.get('trim'):
                kit.put(g['trim'], piping(edges, .0065))
            if g.get('hide', True):
                covered |= field > .025
        else:
            getattr(kit, kind)(slot, **{k: v for k, v in g.items() if k not in ('kind', 'slot')}) if kind != 'sword' else kit.sword(**{k: v for k, v in g.items() if k not in ('kind', 'slot')})

    hair(b, F, kit, d, rng)
    eyes(b, kit, d)

    # visible skin only
    keep = tris[~covered[tris].all(1)]
    skin_alb, skin_nrm = bake_skin(b, F, d, tris, uvt)
    # split vertices on UV seams
    ukeep = uvt[~covered[tris].all(1)]
    key = keep.astype(np.int64) * 100000 + ukeep
    uniq, inv = np.unique(key.ravel(), return_inverse=True)
    vi, ti = uniq // 100000, uniq % 100000
    uv = VT[ti].copy()
    uv[:, 1] = 1 - uv[:, 1]
    skin = Mesh(body_P[vi], inv.reshape(-1, 3), body_W[vi], uv=uv)
    bodyN = vnormals(body_P, tris)

    slots = {'skin': [skin], **kit.parts}
    everything = np.concatenate([body_P] + [m.P for s, ms in kit.parts.items() if s not in ('hair', 'eye', 'lash') for m in ms])
    tree = cKDTree(everything)
    final = {}
    for slot, ms in slots.items():
        P, T, W, U, S, C, Nn = [], [], [], [], [], [], []
        base = 0
        for m in ms:
            m = m if slot != 'skin' else m
            N = bodyN[vi] if slot == 'skin' else vnormals(m.P, m.tris)
            if slot in ('eye', 'hair'):
                col = m.color
            elif slot == 'lash':
                col = np.ones((len(m.P), 3))
            else:
                ao = occlusion(m.P, N, everything, tree)
                col = np.repeat(ao[:, None], 3, 1)
            P.append(m.P); T.append(m.tris + base); W.append(m.W); S.append(m.sway); C.append(col); Nn.append(N)
            U.append(m.uv)
            base += len(m.P)
        final[slot] = {k: np.concatenate(v) for k, v in (('P', P), ('tris', T), ('W', W), ('uv', U), ('sway', S), ('color', C), ('N', Nn))}
    os.makedirs(OUT, exist_ok=True)
    path = f"{OUT}/{d['id']}.glb"
    write_glb(path, final, [skin_alb, skin_nrm], {'P': b.P})
    print(d['id'], os.path.getsize(path) // 1024, 'KB', sum(len(v['tris']) for v in final.values()), 'tris', flush=True)


if __name__ == '__main__':
    from multiprocessing import Pool
    want = [d for d in DESIGNS if not sys.argv[1:] or d['id'] in sys.argv[1:]]
    with Pool(2) as pool:
        pool.map(build, want)
