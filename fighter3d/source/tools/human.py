"""MakeHuman (CC0) base mesh -> one posed, weighted body that fits the game's 65-bone skeleton."""
import gzip, json, struct, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MH = os.environ.get('MH_DATA', os.path.join(HERE, 'mpfb2/src/mpfb/data'))
SKEL_GLB = os.environ.get('SKEL_GLB', os.path.join(HERE, 'skeleton.glb'))


def load_obj():
    V, T, faces, group = [], [], {}, None
    for line in open(f'{MH}/3dobjs/base.obj'):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            T.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f '):
            p = [q.split('/') for q in line.split()[1:]]
            faces.setdefault(group, []).append(([int(q[0]) - 1 for q in p], [int(q[1]) - 1 for q in p]))
    return np.array(V), np.array(T), faces


V0, VT, FACES = load_obj()
_targets = {}


def target(name):
    if name not in _targets:
        rows = [l.split() for l in gzip.open(f'{MH}/targets/{name}.target.gz', 'rt') if l.strip() and l[0] != '#']
        _targets[name] = (np.array([int(r[0]) for r in rows], dtype=int), np.array([[float(x) for x in r[1:4]] for r in rows]).reshape(-1, 3))
    return _targets[name]


def shape(spec):
    """spec: race {african,asian,caucasian: w}, age 0..1 (young->old), muscle -1..1, weight -1..1, detail {target: w}"""
    v = V0.copy()

    def add(name, w):
        if w > 1e-3:
            i, d = target(name)
            v[i] += d * w

    age = spec.get('age', 0.0)
    for race, w in spec['race'].items():
        add(f'macrodetails/{race}-male-young', w * (1 - age))
        add(f'macrodetails/{race}-male-old', w * age)
    mu, we = spec.get('muscle', 0.3), spec.get('weight', 0.0)
    ms = {'maxmuscle': max(mu, 0), 'minmuscle': max(-mu, 0)}
    ms['averagemuscle'] = 1 - abs(mu)
    ws = {'maxweight': max(we, 0), 'minweight': max(-we, 0)}
    ws['averageweight'] = 1 - abs(we)
    for m, a in ms.items():
        for w, b in ws.items():
            for stage, s in (('young', 1 - age), ('old', age)):
                add(f'macrodetails/universal-male-{stage}-{m}-{w}', a * b * s)
    for name, w in spec.get('detail', {}).items():
        folder, base = name.split('/')
        names = [name]
        if base.startswith('*-'):  # symmetric pair
            names = [f'{folder}/l-{base[2:]}', f'{folder}/r-{base[2:]}']
        for n in names:
            add(n, w)
    return v


def group_verts(name):
    return np.array(sorted({i for f, _ in FACES[name] for i in f}))


GROUPS = {n: group_verts(n) for n in FACES}
BODY_N = 13380

RIG = json.load(open(f'{MH}/rigs/standard/rig.game_engine.json'))
RIG = RIG.get('bones', RIG)
WEIGHTS = json.load(open(f'{MH}/rigs/standard/weights.game_engine.json'))['weights']


# ---------- target skeleton ----------
def qmat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def load_skeleton():
    b = open(SKEL_GLB, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    nodes = j['nodes']
    joints = j['skins'][0]['joints']
    parent = {c: i for i, nd in enumerate(nodes) for c in nd.get('children', [])}
    order = []

    def visit(i):
        if i in joints:
            order.append(i)
        for c in nodes[i].get('children', []):
            visit(c)

    visit(next(i for i, nd in enumerate(nodes) if nd['name'] == 'root'))
    names = [nodes[i]['name'] for i in order]
    par = [names.index(nodes[parent[i]]['name']) if nodes[parent[i]]['name'] in names else -1 for i in order]
    local_q = [nodes[i].get('rotation', [0, 0, 0, 1]) for i in order]
    local_t = [np.array(nodes[i].get('translation', [0, 0, 0])) for i in order]
    R, P = [], []
    for k in range(len(order)):
        r = qmat(local_q[k])
        if par[k] < 0:
            R.append(r)
            P.append(local_t[k])
        else:
            R.append(R[par[k]] @ r)
            P.append(P[par[k]] + R[par[k]] @ local_t[k])
    return names, par, local_q, R, np.array(P)


NAMES, PARENT, LOCAL_Q, QR, QP = load_skeleton()
BI = {n: i for i, n in enumerate(NAMES)}
MHNAME = {'Head': 'head', 'root': 'Root'}


def unit(v):
    return v / (np.linalg.norm(v) + 1e-12)


def align(a, b):
    """smallest rotation taking a onto b"""
    a, b = unit(a), unit(b)
    v, c = np.cross(a, b), float(a @ b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c + 1e-9)


def frame(a, b):
    x = unit(a)
    y = unit(b - x * (b @ x))
    return np.stack([x, y, np.cross(x, y)], 1)


CHILD = {}
for s in 'lr':
    CHILD.update({f'upperarm_{s}': f'lowerarm_{s}', f'lowerarm_{s}': f'hand_{s}', f'thigh_{s}': f'calf_{s}', f'calf_{s}': f'foot_{s}'})
    for f in ('index', 'middle', 'ring', 'pinky', 'thumb'):
        CHILD[f'{f}_01_{s}'] = f'{f}_02_{s}'
        CHILD[f'{f}_02_{s}'] = f'{f}_03_{s}'


class Body:
    """shaped, scaled to `height` metres, re-posed into the game skeleton's rest pose"""

    def __init__(self, spec):
        v = shape(spec)
        body = v[:BODY_N]
        k = spec['height'] / (body[:, 1].max() - body[:, 1].min())
        v = (v - [0, body[:, 1].min(), 0]) * k
        self.shaped = v
        J = {}
        for n in NAMES:
            m = MHNAME.get(n, n)
            if m in RIG:
                J[n] = v[GROUPS[RIG[m]['head']['cube_name']]].mean(0) if RIG[m]['head']['cube_name'] in GROUPS else None
        J['root'] = np.zeros(3)
        for n in NAMES:  # leaf bones the MakeHuman rig lacks
            if J.get(n) is None:
                p = NAMES[PARENT[BI[n]]]
                pp = NAMES[PARENT[PARENT[BI[n]]]]
                J[n] = J[p] + (J[p] - J[pp]) * 0.7
        self.joint_shaped = J

        R = [np.eye(3) for _ in NAMES]
        P = [None for _ in NAMES]
        for i, n in enumerate(NAMES):
            p = PARENT[i]
            if p < 0:
                P[i] = J[n]
                continue
            P[i] = P[p] + R[p] @ (J[n] - J[NAMES[p]])
            r = R[p]
            if n.startswith('hand_'):
                s = n[-1]
                a = frame(J[f'middle_01_{s}'] - J[n], J[f'index_01_{s}'] - J[f'pinky_01_{s}'])
                b = frame(QP[BI[f'middle_01_{s}']] - QP[i], QP[BI[f'index_01_{s}']] - QP[BI[f'pinky_01_{s}']])
                r = b @ a.T
            elif n in CHILD:
                c = CHILD[n]
                r = align(R[p] @ (J[c] - J[n]), QP[BI[c]] - QP[i]) @ R[p]
            R[i] = r
        P = np.array(P)

        # skin weights -> 4 per vertex
        W = np.zeros((len(v), len(NAMES)))
        for i, n in enumerate(NAMES):
            for vi, w in WEIGHTS.get(MHNAME.get(n, n), []):
                W[vi, i] += w
        total = W.sum(1)
        for name, vi in GROUPS.items():  # eyes and lashes ride on the head
            if name.startswith('helper') and ('eye' in name):
                W[vi] = 0
                W[vi, BI['Head']] = 1
        total = W.sum(1)
        W[total == 0, BI['root']] = 1
        idx = np.argsort(-W, 1)[:, :4]
        wt = np.take_along_axis(W, idx, 1)
        wt /= wt.sum(1, keepdims=True)
        self.J4, self.W4, self.Wfull = idx, wt, W / W.sum(1, keepdims=True)

        out = np.zeros_like(v)
        for i, n in enumerate(NAMES):
            moved = P[i] + (v - J[n]) @ R[i].T
            out += self.Wfull[:, i:i + 1] * moved
        floor = out[:BODY_N, 1].min()
        out[:, 1] -= floor
        P[:, 1] -= floor
        P[BI['root']] = 0
        self.v, self.P, self.R = out, P, R
        self.height = spec['height']
