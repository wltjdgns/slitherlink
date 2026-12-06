const formatTime = formatClock;

const RS_CARD = { background: 'var(--paper)', border: '1px solid var(--hairline)', borderRadius: 16 };
const RS_TH = { padding: '12px 8px', fontSize: 13, fontWeight: 600, color: 'var(--ink-mute)', textAlign: 'right' };
const RS_TD = { padding: '12px 8px', fontVariantNumeric: 'tabular-nums', textAlign: 'right', fontSize: 16, color: 'var(--ink)' };
const RS_HEAD_ROW = { background: 'var(--paper-warm)', borderBottom: '1px solid var(--hairline)' };
const RS_LINE = { fontSize: 14, color: 'var(--ink-mute)', fontVariantNumeric: 'tabular-nums' };
const RS_time = v => (Number.isFinite(v) ? formatTime(Math.round(v)) : '-');

function RS_Header({ title, subtitle, onMain }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)', margin: 0 }}>{title}</h1>
        <p style={{ fontSize: 14, color: 'var(--ink-mute)', margin: '6px 0 0' }}>{subtitle}</p>
      </div>
      <div style={{ flexShrink: 0 }}><PrimaryButton variant="secondary" onClick={onMain}>메인으로</PrimaryButton></div>
    </div>
  );
}

function RS_Earned({ earned }) {
  if (!earned) return <div style={RS_LINE}>코인 받는 중</div>;
  return (
    <div data-earned style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      {earned.lines.map(([label, n]) => <div key={label} style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink-soft)' }}>{label} +{n}</div>)}
      {earned.error && <div style={{ ...RS_LINE, color: 'var(--danger)' }}>코인을 저장하지 못했습니다.</div>}
      <CoinPill />
    </div>
  );
}

function RS_Message({ children }) {
  return <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--ink-mute)', fontSize: 15 }}>{children}</div>;
}

const RS_bigTime = {
  fontFamily: 'var(--font-num)', fontSize: 'clamp(48px, 14vw, 72px)', fontWeight: 800, lineHeight: 1.05,
  color: 'var(--ink)', fontVariantNumeric: 'tabular-nums',
};

function RS_Buttons({ onAgain, onMain }) {
  return (
    <>
      <PrimaryButton onClick={onAgain}>다시 하기</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={onMain}>메인으로</PrimaryButton>
      <AdSlot place="result" style={{ marginTop: 16 }} />
    </>
  );
}

function ResultScreen({ result, account, saved, best, earned, onAgain, onMain }) {
  const isBest = !result.helped && typeof best === 'number' && result.time <= best;
  const label = puzzleLabel(result.puzzle);

  return (
    <ScreenPage width={400}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)', textAlign: 'center', margin: 0, wordBreak: 'keep-all' }}>
        {label} 완료
      </h1>
      <div style={{ ...RS_CARD, padding: '16px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {isBest && <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>최고 기록</div>}
        <div style={RS_bigTime}>{formatTime(result.time)}</div>
        {account === 'none' && <div style={RS_LINE}>로그인하면 기록이 저장됩니다.</div>}
        {account !== 'none' && saved === undefined && <div style={RS_LINE}>기록 저장 중</div>}
        {saved === false && <div style={{ ...RS_LINE, color: 'var(--danger)' }}>기록을 저장하지 못했습니다.</div>}
        {typeof best === 'number' && <div style={RS_LINE}>{label} 최고 기록 {formatTime(best)}</div>}
        {account === 'guest' && <div style={RS_LINE}>게스트 기록은 이번 접속 동안만 남습니다.</div>}
        {result.helped && <div data-helped style={RS_LINE}>도움을 써서 최고 기록에는 반영되지 않았습니다.</div>}
      </div>
      <div style={{ ...RS_CARD, padding: '12px 20px', textAlign: 'center' }}><RS_Earned earned={earned} /></div>
      <RS_Buttons onAgain={onAgain} onMain={onMain} />
    </ScreenPage>
  );
}

// h:mm:ss above an hour reads badly as a total, so totals are spelled out
const RS_total = sec => {
  const m = Math.floor(sec / 60), h = Math.floor(m / 60);
  return h ? `${h}시간 ${m % 60}분` : m ? `${m}분` : `${sec}초`;
};
const RS_date = at => { const d = new Date(at); return `${d.getMonth() + 1}.${d.getDate()}`; };

// a solved board drawn from a history entry; coordinates are grid units scaled by the viewBox
function SolvedBoard({ entry }) {
  const grid = SlitherGrids.build(entry.shape, entry.size), b = grid.bounds, pad = 0.45;
  const lines = GameRecords.unpackLines(entry.lines, grid.edges.length);
  const seg = on => grid.edges.map(({ a, b: c }, e) => (on(e) ? `M${grid.vertices[a].x} ${grid.vertices[a].y}L${grid.vertices[c].x} ${grid.vertices[c].y}` : '')).join('');
  const font = Math.min(0.95, 1.12 * grid.inradius);
  return (
    <svg data-solved viewBox={`${b.minX - pad} ${b.minY - pad} ${b.w + 2 * pad} ${b.h + 2 * pad}`}
      style={{ display: 'block', width: '100%', height: 'auto', maxHeight: '70vh', background: 'var(--board)', borderRadius: 12 }}>
      {grid.shape !== 'sq' && <path d={seg(() => true)} stroke="var(--guide)" strokeWidth={0.06} fill="none" />}
      {grid.cells.map((cell, k) => entry.clues[k] && entry.clues[k] !== '.' && (
        <text key={k} x={cell.cx} y={cell.cy} dy="0.35em" textAnchor="middle" fontSize={font} fontWeight={600} fontFamily="var(--font-num)" fill="var(--clue-done)">{entry.clues[k]}</text>
      ))}
      {grid.vertices.map((v, i) => <circle key={i} cx={v.x} cy={v.y} r={0.08} fill="var(--dot)" />)}
      <path d={seg(e => lines[e])} stroke="var(--line)" strokeWidth={0.17} strokeLinecap="round" fill="none" />
    </svg>
  );
}

function RS_History({ history }) {
  const [open, setOpen] = React.useState(null);
  if (open) {
    return (
      <div data-solved-open style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>{puzzleLabel(open)} · {formatTime(open.time)}{open.helped ? ' · 도움 사용' : ''}</div>
        <SolvedBoard entry={open} />
        <PrimaryButton variant="secondary" onClick={() => setOpen(null)}>목록으로</PrimaryButton>
      </div>
    );
  }
  return (
    <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 12 }}>
      {history.map((h, i) => (
        <button key={h.at + ':' + i} data-solved-item onClick={() => setOpen(h)} style={{
          padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--font-body)', minWidth: 0,
        }}>
          <SolvedBoard entry={h} />
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{formatTime(h.time)} <span style={{ fontWeight: 400, color: 'var(--ink-mute)' }}>{RS_date(h.at)}</span></div>
          <div style={{ fontSize: 12, color: 'var(--ink-mute)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{Slitherlink.SHAPE_LABELS[h.shape]} · {Slitherlink.LEVEL_LABELS[h.level]}</div>
        </button>
      ))}
    </div>
  );
}

function RecordsScreen({ onMain }) {
  const [fetched, setFetched] = React.useState(undefined);
  React.useEffect(() => { window.fetchSlitherlinkRecords().then(setFetched); }, []);
  const records = fetched && fetched.records;
  const history = (fetched && fetched.history) || [];
  const all = Object.values(records || {});
  const num = v => (Number.isFinite(v) ? v : 0);
  const totalTime = all.reduce((s, r) => s + num(r.totalTime), 0), totalCount = all.reduce((s, r) => s + num(r.playCount), 0);

  const groups = records ? Slitherlink.SHAPES.flatMap(shape => Slitherlink.SIZE_STEPS.map(size => [shapeSizeLabel({ shape, size }), LEVEL_OPTIONS
    .map(([level, levelText]) => [levelText, records[GameRecords.recordKey({ shape, size, level })]])
    .filter(([, r]) => r)])).filter(([, rows]) => rows.length) : [];
  let body;
  if (fetched === undefined) body = <RS_Message>불러오는 중</RS_Message>;
  else if (fetched === null) body = <RS_Message>불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</RS_Message>;
  else if (groups.length === 0) body = <RS_Message>{currentUser ? '아직 기록이 없습니다.' : '로그인하면 기록이 저장됩니다.'}</RS_Message>;
  else body = (
    <table data-records style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <thead>
        <tr style={RS_HEAD_ROW}>
          <th style={{ ...RS_TH, textAlign: 'left', paddingLeft: 16, width: '36%' }}>난이도</th>
          <th style={RS_TH}>판수</th>
          <th style={RS_TH}>최고</th>
          <th style={{ ...RS_TH, paddingRight: 16 }}>평균</th>
        </tr>
      </thead>
      {groups.map(([sizeText, rows]) => (
        <tbody key={sizeText}>
          <tr style={{ borderBottom: '1px solid var(--hairline)' }}>
            <th colSpan={4} style={{ ...RS_TH, textAlign: 'left', padding: '10px 16px 6px', fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>{sizeText}</th>
          </tr>
          {rows.map(([levelText, r]) => {
            const avg = r.playCount > 0 ? r.totalTime / r.playCount : NaN;
            return (
              <tr key={levelText} style={{ borderBottom: '1px solid var(--hairline)' }}>
                <td style={{ ...RS_TD, textAlign: 'left', paddingLeft: 16, fontSize: 15, whiteSpace: 'nowrap' }}>{levelText}</td>
                <td style={RS_TD}>{Number.isFinite(r.playCount) ? r.playCount : '-'}</td>
                <td style={{ ...RS_TD, fontWeight: 700, color: 'var(--accent)' }}>{RS_time(r.bestTime)}</td>
                <td style={{ ...RS_TD, paddingRight: 16, color: 'var(--ink-soft)' }}>{RS_time(avg)}</td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );

  return (
    <ScreenPage width={560}>
      <RS_Header title="내 기록" subtitle="모양, 크기, 난이도별 판수와 시간" onMain={onMain} />
      {totalCount > 0 && (
        <div data-totals style={{ ...RS_CARD, padding: '14px 16px', display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center' }}>
          {[['총 플레이 시간', RS_total(Math.round(totalTime))], ['깬 판', totalCount + '판']].map(([label, value]) => (
            <div key={label}>
              <div style={{ fontSize: 13, color: 'var(--ink-mute)' }}>{label}</div>
              <div style={{ fontFamily: 'var(--font-num)', fontSize: 22, fontWeight: 800, color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ ...RS_CARD, overflow: 'hidden' }}>{body}</div>
      {totalCount > 0 && (
        <div style={{ ...RS_CARD, overflow: 'hidden' }}>
          <div style={{ ...RS_HEAD_ROW, padding: '12px 16px', fontSize: 15, fontWeight: 700, color: 'var(--ink)' }}>깬 퍼즐 <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-mute)' }}>최근 {GameRecords.HISTORY_CAP}판까지</span></div>
          {history.length ? <RS_History history={history} /> : <RS_Message>이번 추가 이전에 깬 판은 그림이 남아 있지 않습니다. 앞으로 깨는 판부터 여기에 모입니다.</RS_Message>}
        </div>
      )}
    </ScreenPage>
  );
}

function MultiResultScreen({ room, userId, roomId, chat = [], displayName, onRematch, onLeave }) {
  const [busy, setBusy] = React.useState(false);
  const isHost = room.host === userId;
  const ranked = RoomRules.rankPlayers(room.players);
  const me = ranked.find(p => p.uid === userId);
  const winner = ranked.length >= 2 && ranked[0].uid === userId && ranked[0].status === 'finished';
  const coinKey = roomId + ':' + room.startTime;
  const [earned, setEarned] = React.useState(null);
  React.useEffect(() => {
    let alive = true;
    grantCoins(coinKey, winner ? '대결 1등' : null, earnCoins(CoinRules.MATCH_WIN, 'slitherlink-match-win')).then(e => alive && setEarned(e));
    return () => { alive = false; };
  }, [coinKey, winner]);
  const rematch = async () => {
    setBusy(true);
    try { await onRematch(); } finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box', background: 'var(--paper-warm)', fontFamily: 'var(--font-body)' }}>
      <div style={{ margin: 'auto', width: 'min(780px, 100%)', display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'center', gap: 16 }}>
        <div style={{ width: 'min(420px, 100%)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ textAlign: 'center' }}>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>대결 결과</h1>
            <p style={{ ...RS_LINE, margin: '6px 0 0' }}>{puzzleLabel(roomPuzzle(room.config))}{me ? ` · 내 순위 ${me.rank}위` : ''}</p>
          </div>
          <RoomStandings ranked={ranked} userId={userId} />
          {earned && (earned.lines.length > 0 || earned.error) && <div style={{ ...RS_CARD, padding: '12px 20px', textAlign: 'center' }}><RS_Earned earned={earned} /></div>}
          {isHost
            ? <PrimaryButton onClick={rematch} disabled={busy}>다시 하기</PrimaryButton>
            : <p style={{ ...RS_LINE, textAlign: 'center', margin: '4px 0' }}>방장이 다시 시작하기를 기다리는 중</p>}
          <PrimaryButton variant="secondary" onClick={onLeave}>나가기</PrimaryButton>
          <AdSlot place="result" style={{ marginTop: 16 }} />
        </div>
        <RoomChat roomId={roomId} userId={userId} displayName={displayName} messages={chat} style={{ width: 'min(320px, 100%)', height: 360 }} />
      </div>
    </div>
  );
}

Object.assign(window, { formatTime, ResultScreen, RecordsScreen, SolvedBoard, MultiResultScreen });
