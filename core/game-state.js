(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const Slitherlink = isNode ? require('./slitherlink.js') : root.Slitherlink;
  if (!Slitherlink) throw new Error('game-state.js: load slitherlink.js before game-state.js');
  const LOCK_MS = 5000;
  const UNKNOWN = 0, LINE = 1, MARK = 2, AUTO_X = 3;
  const MATCH_RULES = { lockMs: LOCK_MS, maxMistakes: null };
  const SOLO_RULES = { lockMs: 0, maxMistakes: 3 };

  function create(size, clues, solution, startedAt, rules = MATCH_RULES) {
    return {
      size, clues, solution,
      edges: new Array(solution.length).fill(UNKNOWN),
      mistakes: 0, lockedUntil: 0, history: [],
      startedAt, finishedAt: null, failedAt: null, rules, helped: false,
    };
  }

  const isLocked = (s, now) => now < s.lockedUntil;
  const lockRemainingMs = (s, now) => Math.max(0, s.lockedUntil - now);
  const isFailed = s => s.failedAt !== null;
  const blocked = (s, now) => s.finishedAt !== null || isFailed(s) || isLocked(s, now);
  const elapsedSeconds = (s, now) => Math.floor(((s.finishedAt ?? s.failedAt ?? now) - s.startedAt) / 1000);

  const allDrawn = (s, edges) => edges.every((v, e) => s.solution[e] === '0' || v === LINE);
  const isComplete = s => allDrawn(s, s.edges);

  function progress(s) {
    let total = 0, drawn = 0;
    for (let e = 0; e < s.edges.length; e++) {
      if (s.solution[e] !== '1') continue;
      total++;
      if (s.edges[e] === LINE) drawn++;
    }
    return total === 0 ? 100 : Math.floor((100 * drawn) / total);
  }

  function cellStatus(s, cell) {
    const clue = s.clues[cell];
    if (clue === '.') return 'open';
    const lines = Slitherlink.cellEdges(s.size, cell).filter(e => s.edges[e] === LINE).length;
    return lines > +clue ? 'over' : lines === +clue ? 'done' : 'open';
  }

  // when every line is drawn the rest becomes automatic X; returns the finish time or null
  function settle(s, edges, now) {
    if (!allDrawn(s, edges)) return null;
    for (let e = 0; e < edges.length; e++) if (edges[e] !== LINE) edges[e] = AUTO_X;
    return now;
  }

  const withEdges = (s, edges, extra) => ({ ...s, ...extra, edges, history: [...s.history, s.edges] });

  function applyLine(s, edge, now) {
    if (blocked(s, now) || s.edges[edge] !== UNKNOWN) return s;
    const edges = s.edges.slice();
    if (s.solution[edge] === '0') {
      edges[edge] = AUTO_X;
      const { lockMs, maxMistakes } = s.rules;
      const mistakes = s.mistakes + 1;
      return withEdges(s, edges, {
        mistakes,
        lockedUntil: lockMs > 0 ? now + lockMs : s.lockedUntil,
        failedAt: maxMistakes && mistakes >= maxMistakes ? now : null,
      });
    }
    edges[edge] = LINE;
    return withEdges(s, edges, { finishedAt: settle(s, edges, now) });
  }

  function applyMark(s, edge, now) {
    const v = s.edges[edge];
    if (blocked(s, now) || (v !== UNKNOWN && v !== MARK)) return s;
    const edges = s.edges.slice();
    edges[edge] = v === UNKNOWN ? MARK : UNKNOWN;
    return withEdges(s, edges, {});
  }

  function undo(s, now) {
    if (blocked(s, now) || s.history.length === 0) return s;
    return { ...s, edges: s.history[s.history.length - 1], history: s.history.slice(0, -1) };
  }

  const truth = (s, e) => (s.solution[e] === '1' ? LINE : AUTO_X);
  const shown = (s, e) => (s.solution[e] === '1' ? s.edges[e] === LINE : s.edges[e] === MARK || s.edges[e] === AUTO_X);

  const cellRevealed = (s, cell) => Slitherlink.cellEdges(s.size, cell).every(e => shown(s, e));

  // paid hint: the cell's four edges take their true state; not undoable, so every history snapshot gets them too
  function revealCell(s, cell, now) {
    const four = Slitherlink.cellEdges(s.size, cell);
    if (blocked(s, now) || cellRevealed(s, cell)) return s;
    const reveal = from => {
      const edges = from.slice();
      for (const e of four) edges[e] = truth(s, e);
      return edges;
    };
    const edges = reveal(s.edges);
    const finishedAt = settle(s, edges, now);
    return { ...s, edges, history: s.history.map(reveal), finishedAt, helped: true };
  }

  function forgiveMistake(s) {
    if (s.finishedAt !== null || isFailed(s) || s.mistakes === 0) return s;
    return { ...s, mistakes: s.mistakes - 1, helped: true };
  }

  const api = {
    LOCK_MS, MATCH_RULES, SOLO_RULES, UNKNOWN, LINE, MARK, AUTO_X,
    create, isFailed, isBlocked: blocked, applyLine, applyMark, undo, revealCell, forgiveMistake,
    isLocked, lockRemainingMs, progress, isComplete, cellStatus, cellRevealed, elapsedSeconds,
  };
  if (isNode) module.exports = api;
  else root.SlitherGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
