(function (root) {
  const SIZES = [5, 7, 10, 15];
  const LEVELS = [1, 2, 3, 4, 5];
  const LEVEL_LABELS = { 1: '아주 쉬움', 2: '쉬움', 3: '보통', 4: '어려움', 5: '아주 어려움' };
  const BASIC = 1, PATTERN = 2, LOOP = 3, TRIAL = 4;

  // ---------- geometry ----------
  // horizontal edge (r, c), r in 0..n, c in 0..n-1: r * n + c
  // vertical edge (r, c), r in 0..n-1, c in 0..n: H + r * (n + 1) + c
  // dot (r, c), r and c in 0..n: r * (n + 1) + c; cell (r, c): r * n + c
  const POP = new Uint8Array(1 << 12);
  for (let i = 1; i < POP.length; i++) POP[i] = POP[i >> 1] + (i & 1);

  const geoCache = {};
  function geometry(n) {
    if (geoCache[n]) return geoCache[n];
    const H = (n + 1) * n, E = 2 * n * (n + 1), D = (n + 1) * (n + 1), C = n * n;
    const h = (r, c) => r * n + c;
    const v = (r, c) => H + r * (n + 1) + c;
    const dot = (r, c) => r * (n + 1) + c;
    const cellEdges = new Int32Array(C * 4);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cellEdges.set([h(r, c), h(r + 1, c), v(r, c), v(r, c + 1)], (r * n + c) * 4);
    const dotEdges = new Int32Array(D * 4).fill(-1);
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
      const d = dot(r, c) * 4;
      if (c > 0) dotEdges[d] = h(r, c - 1);
      if (c < n) dotEdges[d + 1] = h(r, c);
      if (r > 0) dotEdges[d + 2] = v(r - 1, c);
      if (r < n) dotEdges[d + 3] = v(r, c);
    }
    const edgeDots = new Int32Array(E * 2), edgeCells = new Int32Array(E * 2).fill(-1);
    for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) {
      const e = h(r, c);
      edgeDots[e * 2] = dot(r, c); edgeDots[e * 2 + 1] = dot(r, c + 1);
      if (r > 0) edgeCells[e * 2] = (r - 1) * n + c;
      if (r < n) edgeCells[e * 2 + 1] = r * n + c;
    }
    for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) {
      const e = v(r, c);
      edgeDots[e * 2] = dot(r, c); edgeDots[e * 2 + 1] = dot(r + 1, c);
      if (c > 0) edgeCells[e * 2] = r * n + c - 1;
      if (c < n) edgeCells[e * 2 + 1] = r * n + c;
    }

    // one window per dot: the up to four cells around it, with every dot those cells touch
    const windows = [];
    const edgeWindows = Array.from({ length: E }, () => []);
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
      const cells = [];
      for (const [rr, cc] of [[r - 1, c - 1], [r - 1, c], [r, c - 1], [r, c]]) if (rr >= 0 && cc >= 0 && rr < n && cc < n) cells.push(rr * n + cc);
      const edges = [...new Set(cells.flatMap(k => Array.from(cellEdges.subarray(k * 4, k * 4 + 4))))];
      const bit = new Map(edges.map((e, i) => [e, i]));
      const cellMasks = cells.map(k => Array.from(cellEdges.subarray(k * 4, k * 4 + 4)).reduce((m, e) => m | (1 << bit.get(e)), 0));
      const dotIds = [...new Set(edges.flatMap(e => [edgeDots[e * 2], edgeDots[e * 2 + 1]]))];
      const dots = dotIds.map(d => {
        let mask = 0;
        const out = [];
        for (let k = 0; k < 4; k++) {
          const e = dotEdges[d * 4 + k];
          if (e < 0) continue;
          if (bit.has(e)) mask |= 1 << bit.get(e); else out.push(e);
        }
        return { mask, out };
      });
      const w = windows.length;
      windows.push({ cells, edges, cellMasks, dots });
      const touched = new Set(edges);
      for (const d of dots) for (const e of d.out) touched.add(e);
      for (const e of touched) edgeWindows[e].push(w);
    }
    const g = { n, H, E, D, C, cellEdges, dotEdges, edgeDots, edgeCells, windows, edgeWindows: edgeWindows.map(a => Int32Array.from(a)) };
    geoCache[n] = g;
    return g;
  }

  const cellEdgesOf = (n, cell) => Array.from(geometry(n).cellEdges.subarray(cell * 4, cell * 4 + 4));
  const dotEdgesOf = (n, d) => Array.from(geometry(n).dotEdges.subarray(d * 4, d * 4 + 4)).filter(e => e >= 0);
  const edgeDotsOf = (n, e) => [geometry(n).edgeDots[e * 2], geometry(n).edgeDots[e * 2 + 1]];

  // ---------- loops and clues ----------
  const RING = [[-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1]];

  // adding the cell keeps the region simply connected and pinch-free when its in-region neighbours form one arc
  function simpleAdd(n, inside, r, c) {
    let flips = 0, prev = null, first = null;
    for (const [dr, dc] of RING) {
      const rr = r + dr, cc = c + dc;
      const v = rr >= 0 && cc >= 0 && rr < n && cc < n && inside[rr * n + cc] === 1;
      if (first === null) first = v; else if (v !== prev) flips++;
      prev = v;
    }
    if (prev !== first) flips++;
    return flips === 2;
  }

  function regionEdges(n, inside) {
    const g = geometry(n);
    const edges = new Uint8Array(g.E);
    for (let e = 0; e < g.E; e++) {
      const a = g.edgeCells[e * 2], b = g.edgeCells[e * 2 + 1];
      edges[e] = (a >= 0 && inside[a] === 1) !== (b >= 0 && inside[b] === 1) ? 1 : 0;
    }
    return edges;
  }

  // grows a random region that prefers thin arms, so its boundary winds instead of staying a blob
  function makeLoop(n, rng = Math.random) {
    for (;;) {
      const inside = new Uint8Array(n * n);
      const target = Math.round(n * n * (0.4 + 0.2 * rng()));
      inside[Math.floor(rng() * n * n)] = 1;
      let count = 1;
      while (count < target) {
        const cand = [], weight = [];
        let total = 0;
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
          if (inside[r * n + c]) continue;
          let k = 0;
          if (r > 0 && inside[(r - 1) * n + c]) k++;
          if (r < n - 1 && inside[(r + 1) * n + c]) k++;
          if (c > 0 && inside[r * n + c - 1]) k++;
          if (c < n - 1 && inside[r * n + c + 1]) k++;
          if (!k || !simpleAdd(n, inside, r, c)) continue;
          const w = k === 1 ? 4 : k === 2 ? 1 : 0.15;
          cand.push(r * n + c); weight.push(w); total += w;
        }
        if (!cand.length) break;
        let x = rng() * total, i = 0;
        while (i < cand.length - 1 && (x -= weight[i]) > 0) i++;
        inside[cand[i]] = 1;
        count++;
      }
      if (count < 0.35 * n * n || count > 0.65 * n * n) continue;
      const edges = regionEdges(n, inside);
      if (windiness(n, inside, edges) >= 1.2) return edges;
    }
  }

  // loop length over the perimeter of the region's bounding box; 1 means a convex blob such as a rectangle
  function windiness(n, inside, edges) {
    let r0 = n, r1 = -1, c0 = n, c1 = -1, len = 0;
    for (let k = 0; k < n * n; k++) {
      if (!inside[k]) continue;
      const r = Math.floor(k / n), c = k % n;
      r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
    }
    for (const v of edges) len += v;
    return len / (2 * (r1 - r0 + 1 + c1 - c0 + 1));
  }

  function cluesOf(n, loop) {
    const g = geometry(n);
    let out = '';
    for (let k = 0; k < g.C; k++) {
      let s = 0;
      for (let i = 0; i < 4; i++) s += +loop[g.cellEdges[k * 4 + i]];
      if (s > 3) throw new Error('clue 4 at ' + k);
      out += s;
    }
    return out;
  }

  // ---------- solver state ----------
  function parseClues(n, clues) {
    const a = new Int8Array(n * n);
    for (let k = 0; k < n * n; k++) a[k] = clues[k] === '.' || clues[k] === undefined ? -1 : +clues[k];
    return a;
  }

  function newState(g, clue) {
    const st = {
      g, clue,
      edges: new Int8Array(g.E).fill(-1),
      dotL: new Int8Array(g.D), dotU: new Int8Array(g.D),
      cellL: new Int8Array(g.C), cellU: new Int8Array(g.C).fill(4),
      parent: new Int32Array(g.D), comp: new Int32Array(g.D),
      lines: 0, unknown: g.E, closed: false, bad: false,
      queue: [], queued: new Uint8Array(g.D + g.C),
      dirty: new Uint8Array(g.windows.length).fill(1),
      t1: 0,
    };
    for (let d = 0; d < g.D; d++) {
      st.parent[d] = d;
      for (let k = 0; k < 4; k++) if (g.dotEdges[d * 4 + k] >= 0) st.dotU[d]++;
    }
    for (let i = 0; i < g.D + g.C; i++) { st.queue.push(i); st.queued[i] = 1; }
    return st;
  }

  function copyState(st, withDirty) {
    return {
      g: st.g, clue: st.clue,
      edges: st.edges.slice(), dotL: st.dotL.slice(), dotU: st.dotU.slice(), cellL: st.cellL.slice(), cellU: st.cellU.slice(),
      parent: st.parent.slice(), comp: st.comp.slice(),
      lines: st.lines, unknown: st.unknown, closed: st.closed, bad: st.bad,
      queue: st.queue.slice(), queued: st.queued.slice(),
      dirty: withDirty ? st.dirty.slice() : null,
      t1: st.t1,
    };
  }

  function find(st, d) {
    const p = st.parent;
    while (p[d] !== d) { p[d] = p[p[d]]; d = p[d]; }
    return d;
  }

  const push = (st, i) => { if (!st.queued[i]) { st.queued[i] = 1; st.queue.push(i); } };

  function cluesMet(st) {
    for (let k = 0; k < st.g.C; k++) if (st.clue[k] >= 0 && st.cellL[k] !== st.clue[k]) return false;
    return true;
  }

  // a closed loop is fine only when it holds every line and meets every clue
  function set(st, e, v) {
    const cur = st.edges[e];
    if (cur !== -1) { if (cur !== v) st.bad = true; return; }
    const g = st.g;
    st.edges[e] = v;
    st.unknown--;
    const a = g.edgeDots[e * 2], b = g.edgeDots[e * 2 + 1];
    st.dotU[a]--; st.dotU[b]--;
    if (v === 1) { st.dotL[a]++; st.dotL[b]++; st.lines++; }
    push(st, a); push(st, b);
    for (let i = 0; i < 2; i++) {
      const k = g.edgeCells[e * 2 + i];
      if (k < 0) continue;
      st.cellU[k]--;
      if (v === 1) st.cellL[k]++;
      push(st, g.D + k);
    }
    if (st.dirty) { const ws = g.edgeWindows[e]; for (let i = 0; i < ws.length; i++) st.dirty[ws[i]] = 1; }
    if (v !== 1) return;
    const ra = find(st, a), rb = find(st, b);
    if (ra === rb) {
      st.comp[ra]++;
      if (st.comp[ra] !== st.lines || !cluesMet(st)) { st.bad = true; return; }
      st.closed = true;
      for (let x = 0; x < g.E; x++) if (st.edges[x] === -1) set(st, x, 0);
      return;
    }
    st.parent[rb] = ra;
    st.comp[ra] += st.comp[rb] + 1;
  }

  // basic rules: clue counting, dot degree 0 or 2, and a clue 1 or 3 whose corner dot has nowhere else to go
  function propagate(st) {
    const g = st.g, q = st.queue;
    while (q.length && !st.bad) {
      const i = q.pop();
      st.queued[i] = 0;
      if (i < g.D) {
        const L = st.dotL[i], U = st.dotU[i];
        if (L > 2 || (L === 1 && U === 0)) { st.bad = true; break; }
        if (U === 0) continue;
        let to = -1;
        if (L === 2 || (L === 0 && U === 1)) to = 0;
        else if (L === 1 && U === 1) to = 1;
        else if (L === 0 && U === 2) {
          let e1 = -1, e2 = -1;
          for (let k = 0; k < 4; k++) {
            const e = g.dotEdges[i * 4 + k];
            if (e >= 0 && st.edges[e] === -1) { if (e1 < 0) e1 = e; else e2 = e; }
          }
          const shared = commonCell(g, e1, e2);
          if (shared >= 0 && st.clue[shared] === 3) { st.t1 += 2; set(st, e1, 1); set(st, e2, 1); }
          else if (shared >= 0 && st.clue[shared] === 1) { st.t1 += 2; set(st, e1, 0); set(st, e2, 0); }
          continue;
        }
        if (to < 0) continue;
        for (let k = 0; k < 4; k++) {
          const e = g.dotEdges[i * 4 + k];
          if (e >= 0 && st.edges[e] === -1) { st.t1++; set(st, e, to); }
        }
      } else {
        const k = i - g.D, clue = st.clue[k];
        if (clue < 0) continue;
        const L = st.cellL[k], U = st.cellU[k];
        if (L > clue || L + U < clue) { st.bad = true; break; }
        if (U === 0) continue;
        const to = L === clue ? 0 : L + U === clue ? 1 : -1;
        if (to < 0) continue;
        for (let j = 0; j < 4; j++) {
          const e = g.cellEdges[k * 4 + j];
          if (st.edges[e] === -1) { st.t1++; set(st, e, to); }
        }
      }
    }
    if (st.bad) { q.length = 0; return false; }
    return true;
  }

  function commonCell(g, e1, e2) {
    for (let i = 0; i < 2; i++) {
      const k = g.edgeCells[e1 * 2 + i];
      if (k >= 0 && (g.edgeCells[e2 * 2] === k || g.edgeCells[e2 * 2 + 1] === k)) return k;
    }
    return -1;
  }

  // patterns: every way to finish the cells around one dot that its clues and dots allow; edges equal in all of them are forced
  function windowStep(st) {
    const g = st.g;
    for (let w = 0; w < g.windows.length; w++) {
      if (!st.dirty[w]) continue;
      st.dirty[w] = 0;
      const W = g.windows[w];
      let clued = false;
      for (let i = 0; i < W.cells.length; i++) if (st.clue[W.cells[i]] >= 0) clued = true;
      if (!clued) continue;
      let K = 0, U = 0;
      for (let i = 0; i < W.edges.length; i++) {
        const v = st.edges[W.edges[i]];
        if (v === 1) K |= 1 << i; else if (v === -1) U |= 1 << i;
      }
      if (!U) continue;
      const cm = [], cn = [];
      for (let i = 0; i < W.cells.length; i++) { const c = st.clue[W.cells[i]]; if (c >= 0) { cm.push(W.cellMasks[i]); cn.push(c); } }
      const dm = [], dl = [], du = [];
      for (const d of W.dots) {
        let l = 0, u = 0;
        for (const e of d.out) { const v = st.edges[e]; if (v === 1) l++; else if (v === -1) u++; }
        dm.push(d.mask); dl.push(l); du.push(u);
      }
      let all = U, some = 0, any = false;
      for (let s = U; ; s = (s - 1) & U) {
        const m = K | s;
        let ok = true;
        for (let i = 0; ok && i < cm.length; i++) if (POP[m & cm[i]] !== cn[i]) ok = false;
        for (let i = 0; ok && i < dm.length; i++) {
          const deg = POP[m & dm[i]] + dl[i];
          if (deg > 2 || (deg === 1 && du[i] === 0)) ok = false;
        }
        if (ok) { all &= s; some |= s; any = true; }
        if (s === 0) break;
      }
      if (!any) { st.bad = true; return true; }
      const on = all & U, off = U & ~some;
      if (!on && !off) continue;
      for (let i = 0; i < W.edges.length; i++) {
        if (on & (1 << i)) set(st, W.edges[i], 1);
        else if (off & (1 << i)) set(st, W.edges[i], 0);
      }
      return true;
    }
    return false;
  }

  // an edge joining the two ends of one path closes a loop; unless that loop would be the whole answer it is an X
  function loopStep(st) {
    const g = st.g;
    for (let e = 0; e < g.E; e++) {
      if (st.edges[e] !== -1) continue;
      const a = g.edgeDots[e * 2], b = g.edgeDots[e * 2 + 1];
      if (st.dotL[a] !== 1 || st.dotL[b] !== 1) continue;
      const r = find(st, a);
      if (r !== find(st, b)) continue;
      if (st.comp[r] === st.lines && closesAll(st, e)) continue;
      set(st, e, 0);
      return true;
    }
    return false;
  }

  function closesAll(st, e) {
    const g = st.g;
    for (let k = 0; k < g.C; k++) {
      if (st.clue[k] < 0) continue;
      const add = g.edgeCells[e * 2] === k || g.edgeCells[e * 2 + 1] === k ? 1 : 0;
      if (st.cellL[k] + add !== st.clue[k]) return false;
    }
    return true;
  }

  // one-step trial: assume an edge, run the basic rules, a contradiction proves the opposite
  function trialStep(st) {
    const g = st.g;
    const order = [];
    for (let e = 0; e < g.E; e++) {
      if (st.edges[e] !== -1) continue;
      const a = g.edgeDots[e * 2], b = g.edgeDots[e * 2 + 1];
      if (st.dotL[a] === 1 || st.dotL[b] === 1) order.push(e);
    }
    for (let e = 0; e < g.E; e++) {
      if (st.edges[e] !== -1) continue;
      const a = g.edgeDots[e * 2], b = g.edgeDots[e * 2 + 1];
      if (st.dotL[a] !== 1 && st.dotL[b] !== 1) order.push(e);
    }
    for (const e of order) {
      for (const v of [1, 0]) {
        const t = copyState(st, false);
        set(t, e, v);
        if (!t.bad) propagate(t);
        if (t.bad) { set(st, e, 1 - v); return true; }
      }
    }
    return false;
  }

  // weights reflect how much harder each tier feels; effort orders puzzles inside a level band
  const WEIGHT = { 1: 1, 2: 10, 3: 30, 4: 80 };

  function runSolver(n, clues, maxTier = TRIAL) {
    const g = geometry(n);
    const st = newState(g, typeof clues === 'string' ? parseClues(n, clues) : clues);
    const used = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let tier = BASIC;
    for (;;) {
      if (!propagate(st)) return { solved: false, st, used, tier };
      if (st.closed) break;
      if (maxTier >= PATTERN && windowStep(st)) { used[2]++; tier = Math.max(tier, PATTERN); continue; }
      if (maxTier >= LOOP && loopStep(st)) { used[3]++; tier = Math.max(tier, LOOP); continue; }
      if (maxTier >= TRIAL && trialStep(st)) { used[4]++; tier = TRIAL; continue; }
      return { solved: false, st, used, tier };
    }
    used[1] = st.t1;
    const effort = used[1] * WEIGHT[1] + used[2] * WEIGHT[2] + used[3] * WEIGHT[3] + used[4] * WEIGHT[4];
    return { solved: true, st, used, tier, effort };
  }

  const edgeString = st => Array.from(st.edges, v => (v === 1 ? '1' : '0')).join('');

  function solve(n, clues, opts = {}) {
    const r = runSolver(n, clues, opts.maxTier || TRIAL);
    return {
      edges: r.solved ? edgeString(r.st) : null,
      techniques: { basic: r.st.t1, pattern: r.used[2], loop: r.used[3], trial: r.used[4] },
      tier: r.solved ? r.tier : null,
      effort: r.solved ? r.effort : null,
    };
  }

  // full backtracking, independent of the technique tiers
  function countSolutions(n, clues, limit = 2) {
    const g = geometry(n);
    const st = newState(g, typeof clues === 'string' ? parseClues(n, clues) : clues);
    st.dirty = null;
    if (!propagate(st)) return 0;
    let count = 0;
    const pick = s => {
      let best = -1, bestU = 9;
      for (let d = 0; d < g.D; d++) {
        if (s.dotL[d] !== 1 || s.dotU[d] >= bestU) continue;
        best = d; bestU = s.dotU[d];
      }
      if (best >= 0) for (let k = 0; k < 4; k++) { const e = g.dotEdges[best * 4 + k]; if (e >= 0 && s.edges[e] === -1) return e; }
      for (let k = 0; k < g.C; k++) {
        if (s.clue[k] > 0 && s.cellU[k] > 0) for (let j = 0; j < 4; j++) { const e = g.cellEdges[k * 4 + j]; if (s.edges[e] === -1) return e; }
      }
      return -1;
    };
    const dfs = s => {
      if (s.closed) { count++; return; }
      const e = pick(s);
      if (e < 0) return;
      for (const v of [1, 0]) {
        const t = copyState(s, false);
        set(t, e, v);
        if (!t.bad && propagate(t)) dfs(t);
        if (count >= limit) return;
      }
    };
    dfs(st);
    return count;
  }

  // one closed loop that meets every clue
  function isSolution(n, clues, edges) {
    const g = geometry(n);
    const st = newState(g, typeof clues === 'string' ? parseClues(n, clues) : clues);
    st.dirty = null;
    for (let e = 0; e < g.E; e++) if (+edges[e] === 1) { set(st, e, 1); if (st.bad) return false; }
    if (!st.closed) return false;
    for (let d = 0; d < g.D; d++) if (st.dotL[d] !== 0 && st.dotL[d] !== 2) return false;
    return cluesMet(st);
  }

  // ---------- rating ----------
  // 1: basic rules only; 2 and 3: patterns needed, split by effort; 4: loop logic needed; 5: one-step trial needed.
  // every tier occurs at every size, so no level is filled by effort quintiles.
  // CUTS = median effort of pattern-tier puzzles (generated as level 3 with the cut at 0), seeded;
  // re-measure with `node tests/tools/measure-effort.cjs` (400 / 300 / 200 / 80 samples for 5 / 7 / 10 / 15)
  const CUTS = { 5: 75.5, 7: 145.5, 10: 302.5, 15: 672 };
  const TOP_TIER = { 1: BASIC, 2: PATTERN, 3: PATTERN, 4: LOOP, 5: TRIAL };
  function levelOf(n, r) {
    if (!r || !r.solved) return null;
    if (r.tier === PATTERN) return r.effort < CUTS[n] ? 2 : 3;
    return { 1: 1, 3: 4, 4: 5 }[r.tier];
  }
  function rate(n, clues) { return levelOf(n, runSolver(n, clues)); }
  function effort(n, clues) { const r = runSolver(n, clues); return r.solved ? r.effort : null; }

  // ---------- generation ----------
  function* steps(n, level, rng) {
    if (!SIZES.includes(n) || !LEVELS.includes(level)) throw new Error('bad size or level: ' + n + ' ' + level);
    const top = TOP_TIER[level];
    for (;;) {
      const loop = makeLoop(n, rng);
      const clue = parseClues(n, cluesOf(n, loop));
      const order = Array.from({ length: n * n }, (_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      // cheap tiers first: most clues go in the fast passes, the slow tiers only see what is left
      for (let tier = BASIC; tier <= top; tier++) {
        for (const k of order) {
          if (clue[k] < 0) continue;
          const keep = clue[k];
          clue[k] = -1;
          const r = runSolver(n, clue, tier);
          const lv = levelOf(n, r);
          if (lv === null || lv > level) clue[k] = keep;
          yield;
        }
      }
      const r = runSolver(n, clue);
      if (levelOf(n, r) !== level) continue;
      const clues = Array.from(clue, c => (c < 0 ? '.' : String(c))).join('');
      return { size: n, level, clues, solution: Array.from(loop).join('') };
    }
  }

  function generate(n, level, rng = Math.random) {
    const it = steps(n, level, rng);
    for (;;) { const s = it.next(); if (s.done) return s.value; }
  }

  // same puzzle as generate with the same rng, built in slices so the page keeps answering
  function generateAsync(n, level, rng = Math.random, sliceMs = 12) {
    const it = steps(n, level, rng);
    return new Promise((resolve, reject) => {
      const run = () => {
        try {
          const until = Date.now() + sliceMs;
          for (;;) {
            const s = it.next();
            if (s.done) return resolve(s.value);
            if (Date.now() >= until) return setTimeout(run, 0);
          }
        } catch (e) { reject(e); }
      };
      setTimeout(run, 0);
    });
  }

  // shape check for puzzles that arrive from the room database
  function validBoard(b) {
    if (!b || !SIZES.includes(b.size) || !LEVELS.includes(b.level)) return false;
    const n = b.size;
    return typeof b.clues === 'string' && b.clues.length === n * n && /^[0-3.]+$/.test(b.clues)
      && typeof b.solution === 'string' && b.solution.length === 2 * n * (n + 1) && /^[01]+$/.test(b.solution);
  }

  const api = {
    SIZES, LEVELS, LEVEL_LABELS, CUTS, TIERS: { BASIC, PATTERN, LOOP, TRIAL },
    geometry, cellEdges: cellEdgesOf, dotEdges: dotEdgesOf, edgeDots: edgeDotsOf,
    makeLoop, cluesOf, solve, runSolver, countSolutions, isSolution, rate, levelOf, effort, generate, generateAsync, validBoard,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Slitherlink = api;
})(typeof window !== 'undefined' ? window : globalThis);
