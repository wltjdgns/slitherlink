const SB_noSelect = { touchAction: 'manipulation', userSelect: 'none', WebkitUserSelect: 'none', WebkitTapHighlightColor: 'transparent' };
const SB_UNKNOWN = 0, SB_LINE = 1, SB_MARK = 2;
const SB_TAP_WINDOW_MS = 280;
const SB_DOT_ZONE = 0.35;
const SB_EDGE_REACH = 0.42;

function SB_layout(n, size) {
  const avail = Math.min(size.width, size.height);
  const cell = Math.max(8, Math.min(76, Math.floor(avail / (n + 0.9))));
  const pad = Math.floor(cell * 0.45);
  return { n, cell, pad, px: n * cell + 2 * pad };
}

// nearest edge to a point in board pixels; -1 only in a small zone around a cell centre
function SB_edgeAt({ n, cell, pad }, x, y) {
  const gx = (x - pad) / cell, gy = (y - pad) / cell;
  if (gx < -0.5 || gy < -0.5 || gx > n + 0.5 || gy > n + 0.5) return -1;
  const clampCell = v => Math.min(n - 1, Math.max(0, Math.floor(v)));
  const clampLine = v => Math.min(n, Math.max(0, Math.round(v)));
  const cx = clampCell(gx), cy = clampCell(gy), hr = clampLine(gy), vc = clampLine(gx);
  const off = (v, lo) => Math.max(0, lo - v, v - (lo + 1));
  const dh = Math.hypot(off(gx, cx), gy - hr);
  const dv = Math.hypot(off(gy, cy), gx - vc);
  if (Math.min(dh, dv) > SB_EDGE_REACH) return -1;
  return dh <= dv ? hr * n + cx : n * (n + 1) + cy * (n + 1) + vc;
}

function SB_dotNear({ n, cell, pad }, x, y, reach) {
  const gx = (x - pad) / cell, gy = (y - pad) / cell;
  const r = Math.min(n, Math.max(0, Math.round(gy))), c = Math.min(n, Math.max(0, Math.round(gx)));
  return Math.hypot(gx - c, gy - r) <= reach ? { r, c } : null;
}

const SB_edgeBetween = (n, a, b) => (a.r === b.r
  ? a.r * n + Math.min(a.c, b.c)
  : n * (n + 1) + Math.min(a.r, b.r) * (n + 1) + a.c);

function SB_ends(n, e) {
  const H = n * (n + 1);
  if (e < H) { const r = Math.floor(e / n), c = e % n; return [{ r, c }, { r, c: c + 1 }]; }
  const k = e - H, r = Math.floor(k / (n + 1)), c = k % (n + 1);
  return [{ r, c }, { r: r + 1, c }];
}

function SB_X({ x, y, s, auto, w }) {
  return <path d={`M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}`}
    stroke={auto ? 'var(--x-auto)' : 'var(--x-mark)'} strokeWidth={w} strokeLinecap="round" />;
}

const SlitherBoard = React.memo(function SlitherBoard({ state, size, onLine, onMark, locked, disabled, flushRef, onPickCell = null }) {
  const lay = SB_layout(state.size, size);
  const { n, cell, pad, px } = lay;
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
  const blockedNow = () => SlitherGame.isBlocked(stateRef.current, Date.now());

  // returns true when the line was a mistake
  const lineNow = edge => {
    const s = stateRef.current;
    const next = SlitherGame.applyLine(s, edge, Date.now());
    if (next === s) return false;
    stateRef.current = next;
    onLine(edge);
    return next.mistakes > s.mistakes;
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
    return edge !== null && lineNow(edge);
  };
  const armPending = () => {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    p.timer = setTimeout(commitPending, SB_TAP_WINDOW_MS);
  };
  if (flushRef) flushRef.current = commitPending;

  React.useEffect(() => { if (locked || disabled) { dragRef.current = null; dropPending(); } }, [locked, disabled]);
  React.useEffect(() => () => { const p = pendingRef.current; if (p) clearTimeout(p.timer); pendingRef.current = null; }, []);

  const pickAt = p => {
    const c = Math.floor((p.x - pad) / cell), r = Math.floor((p.y - pad) / cell);
    return r >= 0 && c >= 0 && r < n && c < n ? r * n + c : -1;
  };

  const down = e => {
    if (onPickCell) {
      if (e.button !== 0) return;
      e.preventDefault();
      const k = pickAt(at(e));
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
    const tap = second ? 'x' : v === SB_MARK ? 'clear' : v === SB_UNKNOWN && !cooling ? 'line' : null;
    const startDot = SB_dotNear(lay, p.x, p.y, SB_DOT_ZONE);
    dragRef.current = { pointerId: e.pointerId, edge, x: p.x, y: p.y, tap, startDot, cur: null };
    if (tap === 'line') {
      pendingRef.current = { edge, timer: null };
      setPending(edge);
    }
  };

  // a drag goes dot to dot: reaching the zone of the next dot in the same row or column draws the edges on the way
  const step = (d, target) => {
    while (dragRef.current === d && (d.cur.r !== target.r || d.cur.c !== target.c)) {
      const next = d.cur.r === target.r
        ? { r: d.cur.r, c: d.cur.c + Math.sign(target.c - d.cur.c) }
        : { r: d.cur.r + Math.sign(target.r - d.cur.r), c: d.cur.c };
      const edge = SB_edgeBetween(n, d.cur, next);
      d.cur = next;
      if (stateRef.current.edges[edge] === SB_UNKNOWN && lineNow(edge)) dragRef.current = null;
    }
  };

  const move = e => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const p = at(e);
    if (!d.cur) {
      if (Math.hypot(p.x - d.x, p.y - d.y) < cell * 0.3) return;
      if (d.startDot) {
        if (pendingRef.current) commitPending();
        d.cur = d.startDot;
      } else {
        if (pendingRef.current && pendingRef.current.edge === d.edge) dropPending(); else commitPending();
        const [a, b] = SB_ends(n, d.edge);
        const along = a.r === b.r ? p.x - d.x : p.y - d.y;
        d.cur = along >= 0 ? a : b;
      }
      if (dragRef.current !== d || blockedNow()) { dragRef.current = null; return; }
    }
    const target = SB_dotNear(lay, p.x, p.y, SB_DOT_ZONE);
    if (target && (target.r === d.cur.r || target.c === d.cur.c)) step(d, target);
  };

  const end = e => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    if (d.cur) return;
    const released = e.type === 'pointerup';
    if (d.tap === 'line') { if (released) armPending(); else dropPending(); }
    else if (d.tap === 'x') { if (released) { dropPending(); markNow(d.edge); } else armPending(); }
    else if (d.tap === 'clear' && released) {
      markNow(d.edge);
      cooldownRef.current = { edge: d.edge, until: Date.now() + SB_TAP_WINDOW_MS };
    }
  };

  const H = n * (n + 1);
  const lineW = Math.max(3, Math.round(cell * 0.17));
  const xSize = Math.max(2.5, cell * 0.11), xW = Math.max(1.5, cell * 0.06);
  const dotR = Math.max(1.8, cell * 0.08);
  const font = Math.max(10, Math.round(cell * 0.56));
  const pt = (r, c) => [pad + c * cell, pad + r * cell];
  const lines = [], marks = [];
  const solved = state.finishedAt !== null;
  state.edges.forEach((v, edge) => {
    const shown = pending === edge && v === SB_UNKNOWN ? SB_LINE : v;
    if (shown === SB_UNKNOWN || (solved && shown !== SB_LINE)) return;
    const [a, b] = SB_ends(n, edge);
    const [x1, y1] = pt(a.r, a.c), [x2, y2] = pt(b.r, b.c);
    if (shown === SB_LINE) {
      lines.push(<line key={edge} data-edge={edge} data-v={1} data-pending={shown !== v ? 1 : undefined} x1={x1} y1={y1} x2={x2} y2={y2}
        stroke="var(--line)" strokeWidth={lineW} strokeLinecap="round" />);
    } else {
      marks.push(<g key={edge} data-edge={edge} data-v={v}><SB_X x={(x1 + x2) / 2} y={(y1 + y2) / 2} s={xSize} w={xW} auto={v !== SB_MARK} /></g>);
    }
  });
  const clueColor = { open: 'var(--clue)', done: 'var(--clue-done)', over: 'var(--danger)' };
  const clues = [], picks = [];
  for (let k = 0; k < n * n; k++) {
    const ch = state.clues[k];
    if (ch === '.') continue;
    const r = Math.floor(k / n), c = k % n;
    const status = SlitherGame.cellStatus(state, k);
    if (onPickCell && !SlitherGame.cellRevealed(state, k)) picks.push(<rect key={k} data-pick={k} x={pad + c * cell + 2} y={pad + r * cell + 2} width={cell - 4} height={cell - 4} rx={Math.min(6, cell / 6)} fill="var(--pick)" />);
    clues.push(<text key={k} data-clue={k} data-status={status} x={pad + (c + 0.5) * cell} y={pad + (r + 0.5) * cell} dy="0.35em" textAnchor="middle"
      fontSize={font} fontWeight={600} fontFamily="var(--font-num)" fill={clueColor[status]}>{ch}</text>);
  }
  const dots = [];
  for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
    const [x, y] = pt(r, c);
    dots.push(<circle key={r * (n + 1) + c} cx={x} cy={y} r={dotR} fill="var(--dot)" />);
  }

  return (
    <div data-board data-grid data-cell={cell} data-pad={pad} data-n={n}
      onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onContextMenu={e => e.preventDefault()}
      style={{ ...SB_noSelect, position: 'relative', width: px, height: px, flexShrink: 0, touchAction: 'none', cursor: disabled || locked ? 'default' : 'pointer', background: 'var(--board)', borderRadius: 12 }}>
      <svg width={px} height={px} viewBox={`0 0 ${px} ${px}`} style={{ display: 'block', pointerEvents: 'none' }}>
        {picks}
        {clues}
        {marks}
        {dots}
        {lines}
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
function SlitherTools({ onUndo, state, now, disabled, helps = [], picking = false, onCancelPick }) {
  const locked = SlitherGame.isLocked(state, now);
  const off = disabled || locked;
  const lockSec = Math.ceil(SlitherGame.lockRemainingMs(state, now) / 1000);
  const hint = <span data-hint style={{ ...SB_hintText, visibility: locked ? 'hidden' : 'visible' }}>한 번 누르면 선, 두 번 누르면 X</span>;
  const undo = (
    <button data-tool="되돌리기" disabled={off} onClick={onUndo}
      style={{ ...SB_button, flexShrink: 0, padding: helps.length ? '0 12px' : '0 20px', ...SB_off(off) }}>
      되돌리기
    </button>
  );
  return (
    <div style={{ position: 'relative', width: '100%', flexShrink: 0 }}>
      {helps.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>{undo}{hint}</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {undo}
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
            ) : hint}
          </div>
        </div>
      )}
      {locked && (
        <div data-pad="lock" style={{
          position: 'absolute', inset: 0, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 16, color: 'var(--danger)',
        }}>
          <span style={{ background: 'var(--paper)', border: '1px solid var(--danger)', borderRadius: 12, padding: '6px 12px' }}>
            {lockSec}초 동안 입력이 잠겨요
          </span>
        </div>
      )}
    </div>
  );
}

Object.assign(window, { SlitherBoard, SlitherTools });
