(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const UNKNOWN = 0, LINE = 1, MARK = 2, AUTO_X = 3;

  // grid: a SlitherGrids grid; its shape and size step stay on the state for labels.
  // the stored solution is used only by paid help (hint, wrong-line check), never by drawing or completion
  function create(grid, clues, solution, startedAt) {
    return {
      grid, shape: grid.shape, size: grid.size, clues, solution,
      edges: new Array(solution.length).fill(UNKNOWN), fixed: [], history: [],
      startedAt, finishedAt: null, helped: false,
    };
  }

  const blocked = s => s.finishedAt !== null;
  const elapsedSeconds = (s, now) => Math.floor(((s.finishedAt ?? now) - s.startedAt) / 1000);
  const isLine = v => +v === LINE;

  function degrees(grid, lines) {
    const deg = new Array(grid.vertices.length).fill(0);
    grid.edges.forEach(({ a, b }, e) => { if (isLine(lines[e])) { deg[a]++; deg[b]++; } });
    return deg;
  }

  const lineCount = (grid, lines, cell) => grid.cells[cell].edges.filter(e => isLine(lines[e])).length;
  const clueStatusOf = (grid, clues, lines, cell) => {
    if (clues[cell] === '.') return 'open';
    const n = lineCount(grid, lines, cell);
    return n > +clues[cell] ? 'over' : n === +clues[cell] ? 'done' : 'open';
  };
  const cluesMet = (grid, clues, lines) => grid.cells.every((_, k) => clues[k] === '.' || lineCount(grid, lines, k) === +clues[k]);

  // line edges split into connected pieces; each piece lists its edges and vertices
  function pieces(grid, lines) {
    const seen = new Array(grid.edges.length).fill(false), out = [];
    grid.edges.forEach((_, start) => {
      if (seen[start] || !isLine(lines[start])) return;
      const piece = { edges: [], vertices: new Set() }, stack = [start];
      seen[start] = true;
      while (stack.length) {
        const e = stack.pop();
        piece.edges.push(e);
        for (const v of [grid.edges[e].a, grid.edges[e].b]) {
          piece.vertices.add(v);
          for (const f of grid.vertexEdges[v]) if (!seen[f] && isLine(lines[f])) { seen[f] = true; stack.push(f); }
        }
      }
      out.push(piece);
    });
    return out;
  }

  // solved by the rules alone: one closed loop without branches or loose ends, every clue met
  function isSolved({ grid, clues }, lines) {
    const ps = pieces(grid, lines);
    if (ps.length !== 1) return false;
    if (degrees(grid, lines).some(d => d !== 0 && d !== 2)) return false;
    return cluesMet(grid, clues, lines);
  }

  // 'clues' when a closed loop exists but some clue is not met; 'extra' when the clues are met but other lines remain
  function loopNote(s) {
    if (s.finishedAt !== null) return null;
    const deg = degrees(s.grid, s.edges);
    const closed = pieces(s.grid, s.edges).some(p => [...p.vertices].every(v => deg[v] === 2));
    if (!closed) return null;
    return cluesMet(s.grid, s.clues, s.edges) ? 'extra' : 'clues';
  }

  const branchVertices = s => degrees(s.grid, s.edges).flatMap((d, v) => (d >= 3 ? [v] : []));
  const cellStatus = (s, cell) => clueStatusOf(s.grid, s.clues, s.edges, cell);

  // share of clue cells whose count is exactly met, 0-100
  function clueProgress(s) {
    let total = 0, met = 0;
    s.grid.cells.forEach((_, k) => {
      if (s.clues[k] === '.') return;
      total++;
      if (lineCount(s.grid, s.edges, k) === +s.clues[k]) met++;
    });
    return total === 0 ? 0 : Math.floor((100 * met) / total);
  }

  // once solved the remaining edges become automatic X; returns the finish time or null
  function settle(s, edges, now) {
    if (!isSolved(s, edges)) return null;
    for (let e = 0; e < edges.length; e++) if (edges[e] !== LINE) edges[e] = AUTO_X;
    return now;
  }

  const withEdges = (s, edges, now) => ({ ...s, edges, history: [...s.history, s.edges], finishedAt: settle(s, edges, now) });
  const isFixed = (s, edge) => s.fixed.includes(edge);

  function applyLine(s, edge, now) {
    if (blocked(s) || isFixed(s, edge) || s.edges[edge] !== UNKNOWN) return s;
    const edges = s.edges.slice();
    edges[edge] = LINE;
    return withEdges(s, edges, now);
  }

  // X toggles: empty or line becomes X, X becomes empty
  function applyMark(s, edge, now) {
    const v = s.edges[edge];
    if (blocked(s) || isFixed(s, edge) || v === AUTO_X) return s;
    const edges = s.edges.slice();
    edges[edge] = v === MARK ? UNKNOWN : MARK;
    return withEdges(s, edges, now);
  }

  function undo(s) {
    if (blocked(s) || s.history.length === 0) return s;
    return { ...s, edges: s.history[s.history.length - 1], history: s.history.slice(0, -1) };
  }

  const truth = (s, e) => (s.solution[e] === '1' ? LINE : AUTO_X);
  const cellRevealed = (s, cell) => s.grid.cells[cell].edges.every(e => isFixed(s, e));

  // paid hint: all edges of the cell take their true state and stay fixed; every history snapshot gets them too
  function revealCell(s, cell, now) {
    const sides = s.grid.cells[cell].edges;
    if (blocked(s) || cellRevealed(s, cell)) return s;
    const reveal = from => {
      const edges = from.slice();
      for (const e of sides) edges[e] = truth(s, e);
      return edges;
    };
    const edges = reveal(s.edges);
    const fixed = [...new Set([...s.fixed, ...sides])];
    return { ...s, edges, fixed, history: s.history.map(reveal), finishedAt: settle(s, edges, now), helped: true };
  }

  // paid check: drawn lines that are not in the stored solution
  const wrongLines = s => s.edges.flatMap((v, e) => (v === LINE && s.solution[e] !== '1' ? [e] : []));

  const api = {
    UNKNOWN, LINE, MARK, AUTO_X,
    create, isSolved, isBlocked: blocked, applyLine, applyMark, undo, revealCell, wrongLines,
    clueProgress, cellStatus, branchVertices, loopNote, cellRevealed, isFixed, elapsedSeconds,
  };
  if (isNode) module.exports = api;
  else root.SlitherGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
