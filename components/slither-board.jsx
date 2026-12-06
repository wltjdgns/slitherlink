const SB_noSelect = { touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTapHighlightColor: 'transparent' };
const SB_UNKNOWN = 0, SB_LINE = 1, SB_MARK = 2;
const SB_TAP_WINDOW_MS = 280;
const SB_DOT_ZONE = 0.35;
const SB_EDGE_REACH = 0.42;
const SB_PATH_SLACK = 0.55;

// unit = pixels per edge length; ox, oy = pixel position of grid point (0, 0)
function SB_layout(grid, size) {
  const b = grid.bounds;
  const fit = Math.min(size.width / (b.w + 0.9), size.height / (b.h + 0.9));
  const unit = Math.max(8, Math.min(76, Math.floor(fit * 2) / 2));
  const pad = Math.floor(unit * 0.45);
  return { grid, unit, pad, w: b.w * unit + 2 * pad, h: b.h * unit + 2 * pad, ox: pad - b.minX * unit, oy: pad - b.minY * unit };
}

// edges by unit-sized bucket, each edge listed in every bucket within half a unit of it
const SB_buckets = new WeakMap();
function SB_index(grid) {
  if (SB_buckets.has(grid)) return SB_buckets.get(grid);
  const b = grid.bounds, cols = Math.ceil(b.w) + 2, rows = Math.ceil(b.h) + 2;
  const cells = Array.from({ length: cols * rows }, () => []);
  grid.edges.forEach(({ a, b: c }, e) => {
    const p = grid.vertices[a], q = grid.vertices[c];
    const x0 = Math.floor(Math.min(p.x, q.x) - b.minX + 0.5), x1 = Math.floor(Math.max(p.x, q.x) - b.minX + 1.5);
    const y0 = Math.floor(Math.min(p.y, q.y) - b.minY + 0.5), y1 = Math.floor(Math.max(p.y, q.y) - b.minY + 1.5);
    for (let y = Math.max(0, y0); y <= Math.min(rows - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(cols - 1, x1); x++) cells[y * cols + x].push(e);
  });
  const idx = { cols, rows, cells };
  SB_buckets.set(grid, idx);
  return idx;
}

function SB_toGrid(lay, x, y) { return [(x - lay.ox) / lay.unit, (y - lay.oy) / lay.unit]; }

function SB_nearby(grid, gx, gy) {
  const { cols, rows, cells } = SB_index(grid), b = grid.bounds;
  const x = Math.floor(gx - b.minX + 1), y = Math.floor(gy - b.minY + 1);
  return x < 0 || y < 0 || x >= cols || y >= rows ? [] : cells[y * cols + x];
}

function SB_segDist(px, py, p, q) {
  const dx = q.x - p.x, dy = q.y - p.y;
  const t = Math.max(0, Math.min(1, ((px - p.x) * dx + (py - p.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - p.x - t * dx, py - p.y - t * dy);
}

// nearest edge to a point in board pixels; within a pixel the edge whose midpoint is nearer wins; -1 near a cell centre
function SB_edgeAt(lay, x, y) {
  const grid = lay.grid, [gx, gy] = SB_toGrid(lay, x, y), tie = 1 / lay.unit;
  let best = -1, bd = Infinity, bm = Infinity;
  for (const e of SB_nearby(grid, gx, gy)) {
    const p = grid.vertices[grid.edges[e].a], q = grid.vertices[grid.edges[e].b];
    const d = SB_segDist(gx, gy, p, q), m = Math.hypot(gx - (p.x + q.x) / 2, gy - (p.y + q.y) / 2);
    if (d < bd - tie || (d <= bd + tie && m < bm)) { best = e; bd = d; bm = m; }
  }
  return bd <= SB_EDGE_REACH ? best : -1;
}

function SB_dotNear(lay, x, y, reach) {
  const grid = lay.grid, [gx, gy] = SB_toGrid(lay, x, y);
  let best = -1, bd = reach;
  for (const e of SB_nearby(grid, gx, gy)) for (const v of [grid.edges[e].a, grid.edges[e].b]) {
    const d = Math.hypot(gx - grid.vertices[v].x, gy - grid.vertices[v].y);
    if (d <= bd) { best = v; bd = d; }
  }
  return best < 0 ? null : best;
}

const SB_edgeBetween = (grid, a, b) => grid.vertexEdges[a].find(e => grid.edges[e].a === b || grid.edges[e].b === b);

// shortest vertex path from a to b (at most four edges) that stays close to the straight line between them
function SB_path(grid, a, b) {
  const prev = new Map([[a, -1]]);
  let frontier = [a];
  for (let depth = 0; depth < 4 && !prev.has(b); depth++) {
    const next = [];
    for (const v of frontier) for (const e of grid.vertexEdges[v]) {
      const w = grid.edges[e].a === v ? grid.edges[e].b : grid.edges[e].a;
      if (!prev.has(w)) { prev.set(w, v); next.push(w); }
    }
    frontier = next;
  }
  if (!prev.has(b)) return null;
  const path = [];
  for (let v = b; v !== -1; v = prev.get(v)) path.unshift(v);
  const p = grid.vertices[a], q = grid.vertices[b];
  return path.every(v => SB_segDist(grid.vertices[v].x, grid.vertices[v].y, p, q) <= SB_PATH_SLACK) ? path : null;
}

function SB_cellAt(lay, x, y) {
  const grid = lay.grid, [gx, gy] = SB_toGrid(lay, x, y);
  return grid.cells.findIndex(c => {
    let inside = false;
    c.vertices.forEach((v, i) => {
      const p = grid.vertices[v], q = grid.vertices[c.vertices[(i + 1) % c.vertices.length]];
      if ((p.y > gy) !== (q.y > gy) && gx < p.x + ((gy - p.y) * (q.x - p.x)) / (q.y - p.y)) inside = !inside;
    });
    return inside;
  });
}

function SB_X({ x, y, s, auto, w, angle }) {
  return <path transform={`rotate(${angle} ${x} ${y})`} d={`M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}`}
    stroke={auto ? 'var(--x-auto)' : 'var(--x-mark)'} strokeWidth={w} strokeLinecap="round" />;
}

// showRules: marks derived only from the drawn lines (met / exceeded clues, branching dots); flagged: edges lit by the paid check
const SlitherBoard = React.memo(function SlitherBoard({ state, size, onLine, onMark, disabled, flushRef, onPickCell = null, showRules = true, flagged = null }) {
  const grid = state.grid;
  const lay = React.useMemo(() => SB_layout(grid, size), [grid, size.width, size.height]);
  const { unit, pad, w: bw, h: bh } = lay;
  const stateRef = React.useRef(state);
  stateRef.current = state;
  const dragRef = React.useRef(null);
  const pendingRef = React.useRef(null);
  const cooldownRef = React.useRef(null);
  const [pending, setPending] = React.useState(null);

  const at = e => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const blockedNow = () => SlitherGame.isBlocked(stateRef.current);

  const lineNow = edge => {
    const s = stateRef.current;
    const next = SlitherGame.applyLine(s, edge, Date.now());
    if (next === s) return;
    stateRef.current = next;
    onLine(edge);
  };
  const markNow = edge => {
    const s = stateRef.current;
    const next = SlitherGame.applyMark(s, edge, Date.now());
    if (next === s) return;
    stateRef.current = next;
    onMark(edge);
  };

  const takePending = () => {
    const p = pendingRef.current;
    if (!p) return null;
    clearTimeout(p.timer);
    pendingRef.current = null;
    setPending(null);
    return p.edge;
  };
  const dropPending = () => { takePending(); };
  const commitPending = () => {
    const edge = takePending();
    if (edge !== null) lineNow(edge);
  };
  const armPending = () => {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    p.timer = setTimeout(commitPending, SB_TAP_WINDOW_MS);
  };
  if (flushRef) flushRef.current = commitPending;

  React.useEffect(() => { if (disabled) { dragRef.current = null; dropPending(); } }, [disabled]);
  React.useEffect(() => () => { const p = pendingRef.current; if (p) clearTimeout(p.timer); pendingRef.current = null; }, []);

  const down = e => {
    if (onPickCell) {
      if (e.button !== 0) return;
      e.preventDefault();
      const p = at(e);
      const k = SB_cellAt(lay, p.x, p.y);
      if (k >= 0 && state.clues[k] !== '.' && !SlitherGame.cellRevealed(state, k)) onPickCell(k);
      return;
    }
    if (disabled || blockedNow() || dragRef.current || (e.button !== 0 && e.button !== 2)) return;
    e.preventDefault();
    const p = at(e);
    const edge = SB_edgeAt(lay, p.x, p.y);
    if (edge < 0) return;
    if (e.button === 2) {
      commitPending();
      if (!blockedNow()) markNow(edge);
      return;
    }
    const second = pendingRef.current && pendingRef.current.edge === edge;
    if (second) clearTimeout(pendingRef.current.timer);
    else {
      commitPending();
      if (blockedNow()) return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = stateRef.current.edges[edge];
    const cooling = cooldownRef.current && cooldownRef.current.edge === edge && Date.now() < cooldownRef.current.until;
    const fixed = SlitherGame.isFixed(stateRef.current, edge);
    // a tap walks line -> X -> empty; two quick taps on an empty edge give X
    const tap = fixed ? null : second ? 'x' : v === SB_MARK ? 'clear' : v === SB_LINE ? 'cross' : v === SB_UNKNOWN && !cooling ? 'line' : null;
    const startDot = SB_dotNear(lay, p.x, p.y, SB_DOT_ZONE);
    dragRef.current = { pointerId: e.pointerId, edge, x: p.x, y: p.y, tap, startDot, cur: null };
    if (tap === 'line') {
      pendingRef.current = { edge, timer: null };
      setPending(edge);
    }
  };

  // a drag goes dot to dot: reaching the zone of a dot along a short straight run of edges draws those edges
  const step = (d, path) => {
    for (let i = 1; i < path.length && dragRef.current === d; i++) {
      const edge = SB_edgeBetween(grid, d.cur, path[i]);
      d.cur = path[i];
      if (stateRef.current.edges[edge] === SB_UNKNOWN) lineNow(edge);
    }
  };

  const move = e => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const p = at(e);
    if (d.cur === null) {
      if (Math.hypot(p.x - d.x, p.y - d.y) < unit * 0.3) return;
      // the press became a drag, so its own provisional line goes; an older one is committed
      if (pendingRef.current && pendingRef.current.edge === d.edge) dropPending(); else commitPending();
      if (d.startDot !== null) d.cur = d.startDot;
      else {
        const { a, b } = grid.edges[d.edge];
        const va = grid.vertices[a], vb = grid.vertices[b];
        const along = (p.x - d.x) * (vb.x - va.x) + (p.y - d.y) * (vb.y - va.y);
        d.cur = along >= 0 ? a : b;
      }
      if (dragRef.current !== d || blockedNow()) { dragRef.current = null; return; }
    }
    const target = SB_dotNear(lay, p.x, p.y, SB_DOT_ZONE);
    if (target === null || target === d.cur) return;
    const path = SB_path(grid, d.cur, target);
    if (path) step(d, path);
  };

  const end = e => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    if (d.cur !== null) return;
    const released = e.type === 'pointerup';
    if (d.tap === 'line') { if (released) armPending(); else dropPending(); }
    else if (d.tap === 'x') { if (released) { dropPending(); markNow(d.edge); } else armPending(); }
    else if (d.tap === 'cross' && released) markNow(d.edge);
    else if (d.tap === 'clear' && released) {
      markNow(d.edge);
      cooldownRef.current = { edge: d.edge, until: Date.now() + SB_TAP_WINDOW_MS };
    }
  };

  const lineW = Math.max(3, Math.round(unit * 0.17));
  const xSize = Math.max(2.5, unit * 0.11), xW = Math.max(1.5, unit * 0.06);
  const dotR = Math.max(1.8, unit * 0.08);
  const font = Math.max(10, Math.round(unit * Math.min(0.95, 1.12 * grid.inradius)));
  const pt = v => [lay.ox + grid.vertices[v].x * unit, lay.oy + grid.vertices[v].y * unit];
  const lines = [], marks = [];
  const solved = state.finishedAt !== null;
  state.edges.forEach((v, edge) => {
    const shown = pending === edge && v === SB_UNKNOWN ? SB_LINE : v;
    if (shown === SB_UNKNOWN || (solved && shown !== SB_LINE)) return;
    const [x1, y1] = pt(grid.edges[edge].a), [x2, y2] = pt(grid.edges[edge].b);
    if (shown === SB_LINE) {
      lines.push(<line key={edge} data-edge={edge} data-v={1} data-pending={shown !== v ? 1 : undefined} x1={x1} y1={y1} x2={x2} y2={y2}
        stroke="var(--line)" strokeWidth={lineW} strokeLinecap="round" />);
    } else {
      const angle = Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI);
      marks.push(<g key={edge} data-edge={edge} data-v={v}><SB_X x={(x1 + x2) / 2} y={(y1 + y2) / 2} s={xSize} w={xW} angle={angle} auto={v !== SB_MARK} /></g>);
    }
  });
  const flags = (flagged || []).map(edge => {
    const [x1, y1] = pt(grid.edges[edge].a), [x2, y2] = pt(grid.edges[edge].b);
    return <line key={edge} data-flag={edge} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--danger)" strokeWidth={lineW}
      strokeLinecap="round" strokeDasharray={`${lineW * 1.2} ${lineW * 1.4}`} />;
  });
  const clueColor = { open: 'var(--clue)', done: 'var(--clue-done)', over: 'var(--danger)' };
  const clues = [], picks = [], overRings = [];
  grid.cells.forEach((cell, k) => {
    const ch = state.clues[k];
    if (ch === '.') return;
    const cx = lay.ox + cell.cx * unit, cy = lay.oy + cell.cy * unit;
    const status = showRules ? SlitherGame.cellStatus(state, k) : 'open';
    if (onPickCell && !SlitherGame.cellRevealed(state, k)) {
      const corners = cell.vertices.map(v => { const [x, y] = pt(v); return `${cx + (x - cx) * 0.86},${cy + (y - cy) * 0.86}`; }).join(' ');
      picks.push(<polygon key={k} data-pick={k} points={corners} fill="var(--pick)" strokeLinejoin="round" />);
    }
    clues.push(<text key={k} data-clue={k} data-status={showRules ? status : undefined} x={cx} y={cy} dy="0.35em" textAnchor="middle"
      fontSize={font} fontWeight={600} fontFamily="var(--font-num)" fill={clueColor[status]}>{ch}</text>);
    // a ring as well as the colour, so an exceeded clue does not rely on colour alone
    if (status === 'over') overRings.push(<circle key={k} data-over={k} cx={cx} cy={cy} r={font * 0.62} fill="none" stroke="var(--danger)" strokeWidth={Math.max(1.5, unit * 0.05)} />);
  });
  const branches = showRules && !solved ? SlitherGame.branchVertices(state).map(v => {
    const [x, y] = pt(v);
    return <circle key={v} data-branch={v} cx={x} cy={y} r={lineW * 1.35} fill="var(--board)" stroke="var(--danger)" strokeWidth={Math.max(2, lineW * 0.55)} />;
  }) : null;
  const dots = grid.vertices.map((_, v) => { const [x, y] = pt(v); return <circle key={v} cx={x} cy={y} r={dotR} fill="var(--dot)" />; });
  // honeycomb cells are hard to read from dots alone, so their outlines are drawn faintly underneath
  const guide = React.useMemo(() => (grid.shape === 'sq' ? null : grid.edges.map(({ a, b }) => {
    const [x1, y1] = pt(a), [x2, y2] = pt(b);
    return `M${x1} ${y1}L${x2} ${y2}`;
  }).join('')), [grid, lay]);

  return (
    <div data-board data-grid data-shape={grid.shape} data-cell={unit} data-pad={pad} data-ox={lay.ox} data-oy={lay.oy}
      onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onContextMenu={e => e.preventDefault()}
      style={{ ...SB_noSelect, position: 'relative', width: bw, height: bh, flexShrink: 0, touchAction: 'none', cursor: disabled ? 'default' : 'pointer', background: 'var(--board)', borderRadius: 12 }}>
      <svg width={bw} height={bh} viewBox={`0 0 ${bw} ${bh}`} style={{ display: 'block', pointerEvents: 'none' }}>
        {guide && <path d={guide} stroke="var(--guide)" strokeWidth={Math.max(1, unit * 0.06)} fill="none" />}
        {picks}
        {clues}
        {marks}
        {dots}
        {lines}
        {overRings}
        {branches}
        {flags}
      </svg>
    </div>
  );
});

const SB_button = {
  ...SB_noSelect, minHeight: 48, borderRadius: 12, border: '1px solid var(--hairline)', background: 'var(--paper-warm)',
  color: 'var(--ink)', fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 15, cursor: 'pointer', padding: '0 8px', minWidth: 0,
};
const SB_hintText = { flex: 1, minWidth: 0, fontFamily: 'var(--font-body)', fontSize: 14, lineHeight: 1.35, color: 'var(--ink-mute)' };
const SB_off = off => (off ? { opacity: 0.4, cursor: 'default' } : null);
// note: a calm line derived from the drawn lines only, shown in place of the input hint
function SlitherTools({ onUndo, disabled, helps = [], picking = false, onCancelPick, note = null, showRules = true, onToggleRules }) {
  const hint = note
    ? <span data-hint="note" style={{ ...SB_hintText, fontWeight: 700, color: 'var(--ink-soft)' }}>{note}</span>
    : <span data-hint style={SB_hintText}>한 번 누르면 선, 두 번 누르면 X</span>;
  const undo = (
    <button data-tool="되돌리기" disabled={disabled} onClick={onUndo}
      style={{ ...SB_button, flexShrink: 0, padding: '0 12px', ...SB_off(disabled) }}>
      되돌리기
    </button>
  );
  const rules = (
    <button data-tool="규칙 표시" aria-pressed={showRules} onClick={onToggleRules}
      style={{ ...SB_button, minHeight: 44, flexShrink: 0, padding: '0 10px', fontSize: 13, whiteSpace: 'nowrap',
        color: showRules ? 'var(--ink)' : 'var(--ink-mute)', borderColor: showRules ? 'var(--ink-soft)' : 'var(--hairline)' }}>
      규칙 표시 {showRules ? '켬' : '끔'}
    </button>
  );
  const solo = helps.length > 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%', flexShrink: 0 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        {undo}
        {!solo && <span style={{ flex: 1 }} />}
        {!solo && rules}
        {helps.map(h => {
          const hOff = disabled || h.disabled;
          return (
            <button key={h.label} data-help={h.label} disabled={hOff} onClick={h.onClick}
              style={{ ...SB_button, flex: '1 1 auto', padding: '0 10px', whiteSpace: 'nowrap', ...SB_off(hOff) }}>
              {h.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
        {picking ? (
          <>
            <span data-hint="pick" style={{ ...SB_hintText, fontWeight: 700, color: 'var(--accent)' }}>공개할 숫자 칸을 누르세요</span>
            <button data-tool="취소" onClick={onCancelPick} style={{ ...SB_button, minHeight: 44, flexShrink: 0, padding: '0 16px' }}>취소</button>
          </>
        ) : <>{hint}{solo && rules}</>}
      </div>
    </div>
  );
}

Object.assign(window, { SlitherBoard, SlitherTools });
