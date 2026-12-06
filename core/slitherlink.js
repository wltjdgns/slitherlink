(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const Grids = isNode ? require('./grids.js') : root.SlitherGrids;
  if (!Grids) throw new Error('slitherlink.js: load grids.js before slitherlink.js');
  const { SHAPES, SHAPE_LABELS, SIZE_STEPS, SIZE_LABELS } = Grids;
  const LEVELS = [1, 2, 3, 4, 5];
  const LEVEL_LABELS = { 1: '아주 쉬움', 2: '쉬움', 3: '보통', 4: '어려움', 5: '아주 어려움' };
  const BASIC = 1, PATTERN = 2, LOOP = 3, TRIAL = 4;
  // coin rewards depend on the size step only; the shared coin table keys slitherlink sizes as 5 / 7 / 10 / 15
  const COIN_SIZE = { 1: 5, 2: 7, 3: 10, 4: 15 };
  const LEGACY_SQ = [5, 7, 10, 15];

  // ---------- geometry ----------
  // flat typed arrays built from a grid; cell k owns cellEdges[cellOff[k] .. cellOff[k + 1]) in the grid's order,
  // and ringEdges / ringVerts at the same positions in cyclic order, where ring edge i joins ring vertex i and i + 1
  const geoCache = new Map();
  function geometryOf(grid) {
    if (geoCache.has(grid)) return geoCache.get(grid);
    const E = grid.edges.length, D = grid.vertices.length, C = grid.cells.length;
    const csr = lists => {
      const off = new Int32Array(lists.length + 1);
      lists.forEach((l, i) => { off[i + 1] = off[i] + l.length; });
      const flat = new Int32Array(off[lists.length]);
      lists.forEach((l, i) => flat.set(l, off[i]));
      return [off, flat];
    };
    const [cellOff, cellEdges] = csr(grid.cells.map(c => c.edges));
    const ring = grid.cells.map(c => {
      const mid = e => [(grid.vertices[grid.edges[e].a].x + grid.vertices[grid.edges[e].b].x) / 2 - c.cx, (grid.vertices[grid.edges[e].a].y + grid.vertices[grid.edges[e].b].y) / 2 - c.cy];
      const es = c.edges.slice().sort((p, q) => Math.atan2(mid(p)[1], mid(p)[0]) - Math.atan2(mid(q)[1], mid(q)[0]));
      const vs = es.map((e, i) => { const { a, b } = grid.edges[e], prev = grid.edges[es[(i + es.length - 1) % es.length]]; return a === prev.a || a === prev.b ? a : b; });
      return [es, vs];
    });
    const ringEdges = csr(ring.map(r => r[0]))[1], ringVerts = csr(ring.map(r => r[1]))[1];
    const [dotOff, dotEdges] = csr(grid.vertexEdges);
    const edgeDots = new Int32Array(E * 2), edgeCells = new Int32Array(E * 2);
    grid.edges.forEach(({ a, b }, e) => { edgeDots[e * 2] = a; edgeDots[e * 2 + 1] = b; });
    grid.edgeCells.forEach(([a, b], e) => { edgeCells[e * 2] = a; edgeCells[e * 2 + 1] = b; });
    const vx = Float64Array.from(grid.vertices, v => v.x), vy = Float64Array.from(grid.vertices, v => v.y);

    // one window per dot: the cells around it, with every dot those cells touch
    const windows = [];
    const edgeWindows = Array.from({ length: E }, () => []);
    for (let d = 0; d < D; d++) {
      const cells = [...new Set(grid.vertexEdges[d].flatMap(e => grid.edgeCells[e]).filter(k => k >= 0))].sort((a, b) => a - b);
      if (!cells.length) continue;
      const edges = [...new Set(cells.flatMap(k => grid.cells[k].edges))];
      const local = new Map(edges.map((e, i) => [e, i]));
      const dots = [...new Set(edges.flatMap(e => [edgeDots[e * 2], edgeDots[e * 2 + 1]]))];
      const dotLocal = new Map(dots.map((x, i) => [x, i]));
      const cellLocal = new Map(cells.map((k, i) => [k, i]));
      const ec = new Int32Array(edges.length * 2), ed = new Int32Array(edges.length * 2);
      edges.forEach((e, i) => {
        for (let s = 0; s < 2; s++) {
          const k = edgeCells[e * 2 + s];
          ec[i * 2 + s] = cellLocal.has(k) ? cellLocal.get(k) : -1;
          ed[i * 2 + s] = dotLocal.get(edgeDots[e * 2 + s]);
        }
      });
      const out = dots.map(x => grid.vertexEdges[x].filter(e => !local.has(e)));
      const w = windows.length;
      windows.push({ cells: Int32Array.from(cells), edges: Int32Array.from(edges), ec, ed, dots: Int32Array.from(dots), out });
      const touched = new Set(edges);
      for (const o of out) for (const e of o) touched.add(e);
      for (const e of touched) edgeWindows[e].push(w);
    }
    const g = {
      grid, key: grid.key, E, D, C, cellOff, cellEdges, ringEdges, ringVerts, dotOff, dotEdges, edgeDots, edgeCells, vx, vy,
      windows, edgeWindows: edgeWindows.map(a => Int32Array.from(a)), maxClue: grid.cells.map(c => c.edges.length - 1),
    };
    geoCache.set(grid, g);
    return g;
  }
  const geometry = (shape, size) => geometryOf(Grids.build(shape, size));

  const cellEdgesOf = (g, k) => Array.from(g.cellEdges.subarray(g.cellOff[k], g.cellOff[k + 1]));
  const dotEdgesOf = (g, d) => Array.from(g.dotEdges.subarray(g.dotOff[d], g.dotOff[d + 1]));
  const edgeDotsOf = (g, e) => [g.edgeDots[e * 2], g.edgeDots[e * 2 + 1]];

  // ---------- loops and clues ----------
  // adding cell k keeps the region a disk: the sides it shares with the region form one run,
  // and no corner off that run already touches the region (that would pinch or close a hole)
  function simpleAdd(g, inside, touch, k) {
    const o = g.cellOff[k], m = g.cellOff[k + 1] - o;
    const shared = j => { const e = g.ringEdges[o + ((j + m) % m)], a = g.edgeCells[e * 2], b = g.edgeCells[e * 2 + 1]; const nb = a === k ? b : a; return nb >= 0 && inside[nb] === 1; };
    let flips = 0, count = 0;
    for (let j = 0; j < m; j++) { const s = shared(j); if (s) count++; if (s !== shared(j - 1)) flips++; }
    if (flips !== 2) return 0;
    for (let j = 0; j < m; j++) if (!shared(j - 1) && !shared(j) && touch[g.ringVerts[o + j]] > 0) return 0;
    return count;
  }

  function regionEdges(g, inside) {
    const edges = new Uint8Array(g.E);
    for (let e = 0; e < g.E; e++) {
      const a = g.edgeCells[e * 2], b = g.edgeCells[e * 2 + 1];
      edges[e] = (a >= 0 && inside[a] === 1) !== (b >= 0 && inside[b] === 1) ? 1 : 0;
    }
    return edges;
  }

  // rejects the roundest loops on small boards (about 12% of square and 19% of hexagon 작음 regions; larger boards always pass)
  const WIND = { sq: 1.2, hex: 1.3 };

  // grows a random region that prefers thin arms, so its boundary winds instead of staying a blob
  function makeLoop(g, rng = Math.random) {
    const C = g.C, wind = WIND[g.grid.shape] || 1.2;
    for (;;) {
      const inside = new Uint8Array(C), touch = new Int32Array(g.D);
      const add = k => { inside[k] = 1; for (let i = g.cellOff[k]; i < g.cellOff[k + 1]; i++) touch[g.ringVerts[i]]++; };
      const target = Math.round(C * (0.4 + 0.2 * rng()));
      add(Math.floor(rng() * C));
      let count = 1;
      while (count < target) {
        const cand = [], weight = [];
        let total = 0;
        for (let k = 0; k < C; k++) {
          if (inside[k]) continue;
          const n = simpleAdd(g, inside, touch, k);
          if (!n) continue;
          const w = n === 1 ? 4 : n === 2 ? 1 : 0.15;
          cand.push(k); weight.push(w); total += w;
        }
        if (!cand.length) break;
        let x = rng() * total, i = 0;
        while (i < cand.length - 1 && (x -= weight[i]) > 0) i++;
        add(cand[i]);
        count++;
      }
      if (count < 0.35 * C || count > 0.65 * C) continue;
      const edges = regionEdges(g, inside);
      if (windiness(g, inside, edges) >= wind) return edges;
    }
  }

  // loop length over the perimeter of the region's bounding box
  function windiness(g, inside, edges) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, len = 0;
    for (let k = 0; k < g.C; k++) {
      if (!inside[k]) continue;
      for (let i = g.cellOff[k]; i < g.cellOff[k + 1]; i++) {
        const v = g.ringVerts[i];
        x0 = Math.min(x0, g.vx[v]); x1 = Math.max(x1, g.vx[v]); y0 = Math.min(y0, g.vy[v]); y1 = Math.max(y1, g.vy[v]);
      }
    }
    for (const v of edges) len += v;
    return len / (2 * (x1 - x0 + y1 - y0));
  }

  // a clue equal to the cell's side count would mean the loop is that cell alone
  function cluesOf(g, loop) {
    let out = '';
    for (let k = 0; k < g.C; k++) {
      let s = 0;
      for (let i = g.cellOff[k]; i < g.cellOff[k + 1]; i++) s += +loop[g.cellEdges[i]];
      if (s > g.maxClue[k] && g.C > 1) throw new Error('full clue at ' + k);
      out += s;
    }
    return out;
  }

  // ---------- solver state ----------
  function parseClues(g, clues) {
    const a = new Int8Array(g.C);
    for (let k = 0; k < g.C; k++) a[k] = clues[k] === '.' || clues[k] === undefined ? -1 : +clues[k];
    return a;
  }

  function newState(g, clue) {
    const st = {
      g, clue,
      edges: new Int8Array(g.E).fill(-1),
      dotL: new Int8Array(g.D), dotU: new Int8Array(g.D),
      cellL: new Int8Array(g.C), cellU: new Int8Array(g.C),
      parent: new Int32Array(g.D), comp: new Int32Array(g.D),
      lines: 0, unknown: g.E, closed: false, bad: false,
      queue: [], queued: new Uint8Array(g.D + g.C),
      dirty: new Uint8Array(g.windows.length).fill(1),
      t1: 0,
    };
    for (let d = 0; d < g.D; d++) { st.parent[d] = d; st.dotU[d] = g.dotOff[d + 1] - g.dotOff[d]; }
    for (let k = 0; k < g.C; k++) st.cellU[k] = g.cellOff[k + 1] - g.cellOff[k];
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

  // basic rules: clue counting, dot degree 0 or 2, and a clue 1 or (sides - 1) whose corner dot has nowhere else to go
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
          for (let j = g.dotOff[i]; j < g.dotOff[i + 1]; j++) {
            const e = g.dotEdges[j];
            if (st.edges[e] === -1) { if (e1 < 0) e1 = e; else e2 = e; }
          }
          const shared = commonCell(g, e1, e2);
          if (shared >= 0 && st.clue[shared] === g.maxClue[shared]) { st.t1 += 2; set(st, e1, 1); set(st, e2, 1); }
          else if (shared >= 0 && st.clue[shared] === 1) { st.t1 += 2; set(st, e1, 0); set(st, e2, 0); }
          continue;
        }
        if (to < 0) continue;
        for (let j = g.dotOff[i]; j < g.dotOff[i + 1]; j++) {
          const e = g.dotEdges[j];
          if (st.edges[e] === -1) { st.t1++; set(st, e, to); }
        }
      } else {
        const k = i - g.D, clue = st.clue[k];
        if (clue < 0) continue;
        const L = st.cellL[k], U = st.cellU[k];
        if (L > clue || L + U < clue) { st.bad = true; break; }
        if (U === 0) continue;
        const to = L === clue ? 0 : L + U === clue ? 1 : -1;
        if (to < 0) continue;
        for (let j = g.cellOff[k]; j < g.cellOff[k + 1]; j++) {
          const e = g.cellEdges[j];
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

  // ---------- window enumeration ----------
  // scratch for the depth-first walk over a window's unknown edges
  const WN = { need: new Int32Array(16), crem: new Int32Array(16), clued: new Uint8Array(16), deg: new Int32Array(64), drem: new Int32Array(64), dout: new Int32Array(64), ue: new Int32Array(64), all: 0, some: 0, any: false };
  const dotOk = d => WN.drem[d] > 0 || !(WN.deg[d] === 1 && WN.dout[d] === 0);
  const cellOk = c => c < 0 || !WN.clued[c] || WN.need[c] <= WN.crem[c];

  function walk(W, i, m, bits) {
    if (i === m) { WN.all &= bits; WN.some |= bits; WN.any = true; return; }
    const j = WN.ue[i];
    const c0 = W.ec[j * 2], c1 = W.ec[j * 2 + 1], d0 = W.ed[j * 2], d1 = W.ed[j * 2 + 1];
    const { need, crem, clued, deg, drem } = WN;
    drem[d0]--; drem[d1]--;
    if (c0 >= 0) crem[c0]--;
    if (c1 >= 0) crem[c1]--;
    if (deg[d0] < 2 && deg[d1] < 2 && (c0 < 0 || !clued[c0] || need[c0] > 0) && (c1 < 0 || !clued[c1] || need[c1] > 0)) {
      deg[d0]++; deg[d1]++;
      if (c0 >= 0) need[c0]--;
      if (c1 >= 0) need[c1]--;
      if (dotOk(d0) && dotOk(d1) && cellOk(c0) && cellOk(c1)) walk(W, i + 1, m, bits | (1 << i));
      deg[d0]--; deg[d1]--;
      if (c0 >= 0) need[c0]++;
      if (c1 >= 0) need[c1]++;
    }
    if (dotOk(d0) && dotOk(d1) && cellOk(c0) && cellOk(c1)) walk(W, i + 1, m, bits);
    drem[d0]++; drem[d1]++;
    if (c0 >= 0) crem[c0]++;
    if (c1 >= 0) crem[c1]++;
  }

  // every way to finish the cells around one dot that its clues and dots allow; edges equal in all of them are forced
  function windowStep(st) {
    const g = st.g;
    for (let w = 0; w < g.windows.length; w++) {
      if (!st.dirty[w]) continue;
      st.dirty[w] = 0;
      const W = g.windows[w];
      let clued = false;
      for (let i = 0; i < W.cells.length; i++) if (st.clue[W.cells[i]] >= 0) clued = true;
      if (!clued) continue;
      let m = 0;
      for (let i = 0; i < W.edges.length; i++) if (st.edges[W.edges[i]] === -1) WN.ue[m++] = i;
      if (!m) continue;
      for (let c = 0; c < W.cells.length; c++) {
        const k = W.cells[c];
        WN.clued[c] = st.clue[k] >= 0 ? 1 : 0;
        WN.need[c] = st.clue[k] - st.cellL[k];
        WN.crem[c] = st.cellU[k];
      }
      for (let d = 0; d < W.dots.length; d++) {
        let u = 0;
        for (const e of W.out[d]) if (st.edges[e] === -1) u++;
        const x = W.dots[d];
        WN.deg[d] = st.dotL[x];
        WN.drem[d] = st.dotU[x] - u;
        WN.dout[d] = u;
      }
      let possible = true;
      for (let c = 0; c < W.cells.length; c++) if (WN.clued[c] && (WN.need[c] < 0 || !cellOk(c))) possible = false;
      for (let d = 0; d < W.dots.length; d++) if (WN.deg[d] > 2 || !dotOk(d)) possible = false;
      WN.all = (1 << m) - 1; WN.some = 0; WN.any = false;
      if (possible) walk(W, 0, m, 0);
      if (!WN.any) { st.bad = true; return true; }
      const on = WN.all, off = ((1 << m) - 1) & ~WN.some;
      if (!on && !off) continue;
      for (let i = 0; i < m; i++) {
        const e = W.edges[WN.ue[i]];
        if (on & (1 << i)) set(st, e, 1);
        else if (off & (1 << i)) set(st, e, 0);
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

  // weights reflect how much harder each tier feels; effort sums the deductions a solve takes
  const WEIGHT = { 1: 1, 2: 10, 3: 30, 4: 80 };

  const clueArray = (g, clues) => (typeof clues === 'string' ? parseClues(g, clues) : clues);

  function runSolver(g, clues, maxTier = TRIAL) {
    const st = newState(g, clueArray(g, clues));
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

  function solve(g, clues, opts = {}) {
    const r = runSolver(g, clues, opts.maxTier || TRIAL);
    return {
      edges: r.solved ? edgeString(r.st) : null,
      techniques: { basic: r.st.t1, pattern: r.used[2], loop: r.used[3], trial: r.used[4] },
      tier: r.solved ? r.tier : null,
      effort: r.solved ? r.effort : null,
    };
  }

  // full backtracking, independent of the technique tiers
  function countSolutions(g, clues, limit = 2) {
    const st = newState(g, clueArray(g, clues));
    st.dirty = null;
    if (!propagate(st)) return 0;
    let count = 0;
    const pick = s => {
      let best = -1, bestU = 99;
      for (let d = 0; d < g.D; d++) {
        if (s.dotL[d] !== 1 || s.dotU[d] >= bestU) continue;
        best = d; bestU = s.dotU[d];
      }
      if (best >= 0) for (let j = g.dotOff[best]; j < g.dotOff[best + 1]; j++) { const e = g.dotEdges[j]; if (s.edges[e] === -1) return e; }
      for (let k = 0; k < g.C; k++) {
        if (s.clue[k] > 0 && s.cellU[k] > 0) for (let j = g.cellOff[k]; j < g.cellOff[k + 1]; j++) { const e = g.cellEdges[j]; if (s.edges[e] === -1) return e; }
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
  function isSolution(g, clues, edges) {
    const st = newState(g, clueArray(g, clues));
    st.dirty = null;
    for (let e = 0; e < g.E; e++) if (+edges[e] === 1) { set(st, e, 1); if (st.bad) return false; }
    if (!st.closed) return false;
    for (let d = 0; d < g.D; d++) if (st.dotL[d] !== 0 && st.dotL[d] !== 2) return false;
    return cluesMet(st);
  }

  // ---------- rating ----------
  // a level is the hardest rule the solver needs, how long the solve is and how many clues stay on the board:
  // 1: basic rules only with at least FLOOR[1] of the cells clued; 2: basic rules only, as few clues as they allow;
  // 3: window enumeration needed with effort under CUTS, generated keeping at least FLOOR[3] clued;
  // 4: window enumeration needed with effort from CUTS up; 5: loop logic needed (one-step trial puzzles also rate 5 but are not generated).
  // FLOOR[1] sits above nearly every minimal basic puzzle, FLOOR[3] between minimal basic and minimal window puzzles.
  // CUTS = lower quartile of the effort of minimal window puzzles (generated as level 4 with the cut at 0), seeded;
  // re-measure with `node tests/tools/measure-effort.cjs`
  const FLOOR = { sq: { 1: 0.62, 3: 0.48 }, hex: { 1: 0.66, 3: 0.5 } };
  const CUTS = {
    'sq-1': 65.5, 'sq-2': 128.5, 'sq-3': 271.5, 'sq-4': 626,
    'hex-1': 107.5, 'hex-2': 215.5, 'hex-3': 441.5, 'hex-4': 987.5,
  };
  const TOP_TIER = { 1: BASIC, 2: BASIC, 3: PATTERN, 4: PATTERN, 5: LOOP };
  const minClues = (g, level) => Math.ceil((FLOOR[g.grid.shape][level] || 0) * g.C - 1e-9);
  function levelOf(g, r) {
    if (!r || !r.solved) return null;
    if (r.tier >= LOOP) return 5;
    if (r.tier === PATTERN) return r.effort < CUTS[g.key] ? 3 : 4;
    let n = 0;
    for (let k = 0; k < g.C; k++) if (r.st.clue[k] >= 0) n++;
    return n >= minClues(g, 1) ? 1 : 2;
  }
  function rate(g, clues) { return levelOf(g, runSolver(g, clues)); }
  function effort(g, clues) { const r = runSolver(g, clues); return r.solved ? r.effort : null; }

  // ---------- puzzles ----------
  // rooms and boards written before shapes existed carry only size 5 / 7 / 10 / 15: those are squares
  function normPuzzle(p) {
    if (!p) return null;
    let { shape, size } = p;
    if (shape === undefined) { size = LEGACY_SQ.indexOf(size) + 1; shape = 'sq'; }
    return SHAPES.includes(shape) && SIZE_STEPS.includes(size) ? { shape, size } : null;
  }
  const coinDetail = p => ({ size: COIN_SIZE[p.size], difficulty: p.level });
  const cellCount = (shape, size) => Grids.build(shape, size).cells.length;

  // ---------- generation ----------
  function* steps(shape, size, level, rng) {
    if (!SHAPES.includes(shape) || !SIZE_STEPS.includes(size) || !LEVELS.includes(level)) throw new Error('bad shape, size or level: ' + shape + ' ' + size + ' ' + level);
    const g = geometry(shape, size);
    const top = TOP_TIER[level], floor = minClues(g, level);
    for (;;) {
      const loop = makeLoop(g, rng);
      const clue = parseClues(g, cluesOf(g, loop));
      const order = Array.from({ length: g.C }, (_, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      // cheap tiers first: most clues go in the fast passes, the slow tiers only see what is left; easy levels stop at their clue floor
      let count = g.C;
      for (let tier = BASIC; tier <= top && count > floor; tier++) {
        for (const k of order) {
          if (count <= floor) break;
          if (clue[k] < 0) continue;
          const keep = clue[k];
          clue[k] = -1;
          const r = runSolver(g, clue, tier);
          const lv = levelOf(g, r);
          if (lv === null || lv > level) clue[k] = keep;
          else count--;
          yield;
        }
      }
      const r = runSolver(g, clue);
      if (levelOf(g, r) !== level) continue;
      const clues = Array.from(clue, c => (c < 0 ? '.' : String(c))).join('');
      return { shape, size, level, clues, solution: Array.from(loop).join('') };
    }
  }

  function generate(shape, size, level, rng = Math.random) {
    const it = steps(shape, size, level, rng);
    for (;;) { const s = it.next(); if (s.done) return s.value; }
  }

  // same puzzle as generate with the same rng, built in slices so the page keeps answering
  function generateAsync(shape, size, level, rng = Math.random, sliceMs = 12) {
    return new Promise((resolve, reject) => {
      let it;
      const run = () => {
        try {
          it = it || steps(shape, size, level, rng);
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
    const p = normPuzzle(b);
    if (!p || !LEVELS.includes(b.level)) return false;
    const g = geometry(p.shape, p.size);
    if (typeof b.clues !== 'string' || b.clues.length !== g.C || typeof b.solution !== 'string' || b.solution.length !== g.E || !/^[01]+$/.test(b.solution)) return false;
    for (let k = 0; k < g.C; k++) { const ch = b.clues[k]; if (ch !== '.' && !(ch >= '0' && +ch <= g.maxClue[k])) return false; }
    return true;
  }

  const api = {
    SHAPES, SHAPE_LABELS, SIZE_STEPS, SIZE_LABELS, LEVELS, LEVEL_LABELS, CUTS, FLOOR, COIN_SIZE, TIERS: { BASIC, PATTERN, LOOP, TRIAL },
    geometry, geometryOf, cellEdges: cellEdgesOf, dotEdges: dotEdgesOf, edgeDots: edgeDotsOf,
    makeLoop, cluesOf, solve, runSolver, countSolutions, isSolution, rate, levelOf, effort, generate, generateAsync, validBoard,
    normPuzzle, coinDetail, cellCount,
  };
  if (isNode) module.exports = api;
  else root.Slitherlink = api;
})(typeof window !== 'undefined' ? window : globalThis);
