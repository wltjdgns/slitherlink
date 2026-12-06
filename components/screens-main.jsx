const SHAPE_OPTIONS = Slitherlink.SHAPES.map(sh => [sh, Slitherlink.SHAPE_LABELS[sh]]);
const sizeOptions = shape => Slitherlink.SIZE_STEPS.map(z => [z, Slitherlink.SIZE_LABELS[z], `${Slitherlink.cellCount(shape, z)}칸`]);
const LEVEL_OPTIONS = Slitherlink.LEVELS.map(l => [l, Slitherlink.LEVEL_LABELS[l]]);
const DEFAULT_PUZZLE = { shape: 'hex', size: 2, level: 3 };
const shapeSizeLabel = ({ shape, size }) => `${Slitherlink.SHAPE_LABELS[shape]} · ${Slitherlink.SIZE_LABELS[size]}`;
const puzzleLabel = p => `${shapeSizeLabel(p)} · ${Slitherlink.LEVEL_LABELS[p.level]}`;
// rooms made before shapes existed hold { size: 5 / 7 / 10 / 15, difficulty }: those are squares
function roomPuzzle(config) {
  const c = config || {};
  const p = Slitherlink.normPuzzle(c) || DEFAULT_PUZZLE;
  return { shape: p.shape, size: p.size, level: Slitherlink.LEVELS.includes(c.difficulty) ? c.difficulty : DEFAULT_PUZZLE.level };
}

function PrimaryButton({ children, variant = 'primary', disabled = false, onClick }) {
  const styles = {
    primary: { bg: 'var(--accent)', color: 'var(--paper)', border: 'var(--accent)' },
    secondary: { bg: 'var(--paper)', color: 'var(--ink)', border: 'var(--hairline)' },
    ghost: { bg: 'transparent', color: 'var(--ink-soft)', border: 'var(--hairline)' },
  };
  const s = styles[variant] || styles.primary;
  return (
    <button disabled={disabled} onClick={onClick} style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      padding: '12px 14px', fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 600,
      background: s.bg, color: s.color, border: `1px solid ${s.border}`,
      borderRadius: 12, cursor: disabled ? 'not-allowed' : 'pointer',
      opacity: disabled ? 0.5 : 1, minHeight: 48, width: '100%', boxSizing: 'border-box',
    }}>
      {children}
    </button>
  );
}

function ScreenPage({ width = 360, children }) {
  return (
    <div style={{
      minHeight: '100%', display: 'flex', flexDirection: 'column', padding: 16, boxSizing: 'border-box',
      background: 'var(--paper-warm)', fontFamily: 'var(--font-body)',
    }}>
      <div style={{ margin: 'auto', width: `min(${width}px, 100%)`, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {children}
      </div>
    </div>
  );
}

const MS_input = {
  padding: 12, minHeight: 48, borderRadius: 12, border: '1px solid var(--hairline)', fontSize: 16,
  fontFamily: 'inherit', textAlign: 'center', background: 'var(--paper)', color: 'var(--ink)', boxSizing: 'border-box', width: '100%',
};
const MS_note = { fontSize: 14, color: 'var(--ink-mute)', textAlign: 'center', margin: 0 };

function useCoins() {
  const [coins, setCoins] = React.useState(Coins.balance());
  React.useEffect(() => Coins.subscribe(setCoins), []);
  return coins;
}

function CoinPill() {
  const coins = useCoins();
  return (
    <span data-coins style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0, padding: '3px 8px', borderRadius: 999,
      border: '1px solid var(--hairline)', background: 'var(--paper)', color: 'var(--ink)',
      fontFamily: 'var(--font-body)', fontWeight: 700, fontSize: 14, lineHeight: '20px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--coin)', flexShrink: 0 }} />
      코인 {coins}
    </span>
  );
}

// Coins.lastError() belongs to the operation whose promise just resolved, so read it in the first then
const coinStatus = p => p.then(value => ({ value, ok: !Coins.lastError() }));
const CN_grants = {};
function grantCoins(key, label, run) {
  const g = CN_grants[key] || (CN_grants[key] = { lines: [], error: false, seen: {}, chain: Promise.resolve() });
  if (label && !g.seen[label]) {
    g.seen[label] = true;
    g.chain = g.chain.then(async () => {
      const { value, ok } = await run();
      if (!ok) g.error = true;
      else if (value > 0) g.lines.push([label, value]);
    });
  }
  return g.chain.then(() => ({ lines: [...g.lines], error: g.error }));
}
const earnCoins = (amount, reason) => () => coinStatus(Coins.earn(amount, reason)).then(r => ({ ok: r.ok, value: amount }));
const claimDailyCoins = () => coinStatus(Coins.claimDaily());

function MS_Title() {
  return (
    <div style={{ textAlign: 'center', marginBottom: 16 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--ink)', margin: 0 }}>슬리더링크</h1>
      <p style={{ ...MS_note, marginTop: 6 }}>선을 이어 고리 하나를 만들어요</p>
    </div>
  );
}

// 하는 법: 두 줄 설명과 작은 그림(숫자 3·2·1·2 인 2x2 조각과 그 둘레를 지나는 고리 일부)
function MS_HowTo() {
  const u = 40, m = 8, s = 2 * u + 2 * m;
  const p = (x, y) => `${m + x * u} ${m + y * u}`;
  const clues = [['3', 0, 0], ['2', 1, 0], ['1', 0, 1], ['2', 1, 1]];
  return (
    <div data-howto style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--paper)', border: '1px solid var(--hairline)' }}>
      <svg width={s} height={s} viewBox={`0 0 ${s} ${s}`} style={{ flexShrink: 0, borderRadius: 8, background: 'var(--board)' }} aria-hidden="true">
        {clues.map(([t, x, y]) => <text key={t + x + y} x={m + (x + 0.5) * u} y={m + (y + 0.5) * u + 7} textAnchor="middle" fontSize={20} fontWeight={600} fontFamily="var(--font-num)" fill="var(--clue)">{t}</text>)}
        <path d={`M${p(0, 2)}L${p(0, 0)}L${p(1, 0)}L${p(1, 1)}L${p(2, 1)}L${p(2, 2)}`} fill="none" stroke="var(--line)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        {[0, 1, 2].flatMap(y => [0, 1, 2].map(x => <circle key={x + 3 * y} cx={m + x * u} cy={m + y * u} r={3} fill="var(--dot)" />))}
      </svg>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--ink-soft)', wordBreak: 'keep-all' }}>
        칸 숫자만큼 둘레에 선을 그어 끊김 없는 고리 하나로 이어요. 선이 맞는지는 알려 주지 않고, 고리가 닫히고 숫자가 다 맞으면 끝나요.
      </p>
    </div>
  );
}

function MS_NicknameSetup({ user, onNickname, onLogout }) {
  const [name, setName] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError('닉네임을 입력해 주세요.');
    setBusy(true);
    let saved = false;
    try {
      if (!(await window.checkNicknameAvailable(trimmed, user.uid))) return setError('이미 쓰는 닉네임입니다.');
      saved = await window.saveGameNickname(user.uid, trimmed);
      if (!saved) setError('닉네임을 저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
    if (saved) onNickname(trimmed);
  };

  return (
    <ScreenPage>
      <MS_Title />
      <p style={MS_note}>대결에서 보일 닉네임을 정해 주세요.</p>
      <input autoFocus value={name} maxLength={12} placeholder="닉네임 (12자까지)"
        onChange={e => { setName(e.target.value); setError(''); }}
        onKeyDown={e => { if (e.key === 'Enter') submit(); }} style={MS_input} />
      {error && <p style={{ ...MS_note, color: 'var(--danger)' }}>{error}</p>}
      <PrimaryButton onClick={submit} disabled={busy}>{busy ? '확인 중' : '저장'}</PrimaryButton>
      <PrimaryButton variant="ghost" onClick={onLogout}>로그아웃</PrimaryButton>
    </ScreenPage>
  );
}

function MainScreen({ user, offline = false, onSolo, onMulti, onRecords, onLogin, onLogout, onGuest, onNickname }) {
  const [askName, setAskName] = React.useState(null);
  const [guestName, setGuestName] = React.useState('');

  if (user && !user.guest && !user.name) return <MS_NicknameSetup user={user} onNickname={onNickname} onLogout={onLogout} />;

  const startGuest = async () => {
    const next = askName;
    await onGuest(guestName);
    setAskName(null);
    if (next === 'multi') onMulti();
  };
  const multi = () => (user ? onMulti() : setAskName('multi'));

  return (
    <ScreenPage>
      <MS_Title />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginTop: -8 }}>
        <CoinPill />
        {!Coins.persistent() && <p style={MS_note}>로그인하면 코인이 저장됩니다</p>}
      </div>
      {offline && <p style={{ ...MS_note, color: 'var(--danger)' }}>서버에 연결할 수 없어 싱글플레이만 됩니다.</p>}
      <PrimaryButton onClick={onSolo}>싱글플레이</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={multi} disabled={offline}>멀티플레이</PrimaryButton>
      <PrimaryButton variant="secondary" onClick={onRecords} disabled={offline}>기록</PrimaryButton>

      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 16, fontWeight: 600, color: 'var(--ink)' }}>
              {user.name}{user.guest && <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-mute)', marginLeft: 6 }}>게스트</span>}
            </span>
            <div style={{ flexShrink: 0 }}>
              <PrimaryButton variant="ghost" onClick={onLogout}>{user.guest ? '나가기' : '로그아웃'}</PrimaryButton>
            </div>
          </div>
        ) : askName ? (
          <>
            {askName === 'multi' && <p style={MS_note}>대결하려면 닉네임이 필요합니다.</p>}
            <input autoFocus value={guestName} maxLength={12} placeholder="게스트 닉네임 (비우면 자동)"
              onChange={e => setGuestName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') startGuest(); }} style={MS_input} />
            <PrimaryButton variant="secondary" onClick={startGuest}>이 닉네임으로 시작</PrimaryButton>
            <PrimaryButton variant="ghost" onClick={onLogin}>로그인(구글)</PrimaryButton>
          </>
        ) : (
          <>
            <p style={MS_note}>로그인하면 기록이 저장됩니다.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <PrimaryButton variant="ghost" onClick={onLogin} disabled={offline}>로그인(구글)</PrimaryButton>
              <PrimaryButton variant="ghost" onClick={() => setAskName('guest')} disabled={offline}>게스트로 시작</PrimaryButton>
            </div>
          </>
        )}
      </div>
      <AdSlot place="main" style={{ marginTop: 16 }} />
    </ScreenPage>
  );
}

const MS_label = { fontSize: 13, fontWeight: 600, color: 'var(--ink-soft)', marginBottom: 6, display: 'block' };

function MS_Choices({ label, options, value, onChange, spans }) {
  return (
    <div>
      <span style={MS_label}>{label}</span>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${spans ? 6 : options.length}, 1fr)`, gap: 8 }}>
        {options.map(([v, text, sub], i) => (
          <button key={v} data-choice={label + ':' + v} onClick={() => onChange(v)} style={{
            gridColumn: spans ? `span ${spans[i]}` : 'auto', minHeight: 44, minWidth: 0, padding: '2px 4px', borderRadius: 12,
            fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', lineHeight: 1.2,
            border: `1px solid ${value === v ? 'var(--ink)' : 'var(--hairline)'}`,
            background: value === v ? 'var(--ink)' : 'var(--paper)', color: value === v ? 'var(--paper)' : 'var(--ink)',
          }}>
            <span>{text}</span>
            {sub && <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.75 }}>{sub}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

function PuzzlePicker({ value, onChange }) {
  return (
    <>
      <MS_Choices label="모양" options={SHAPE_OPTIONS} value={value.shape} onChange={shape => onChange({ ...value, shape })} />
      <MS_Choices label="크기" options={sizeOptions(value.shape)} value={value.size} onChange={size => onChange({ ...value, size })} />
      <MS_Choices label="난이도" options={LEVEL_OPTIONS} value={value.level} onChange={level => onChange({ ...value, level })} spans={[2, 2, 2, 3, 3]} />
    </>
  );
}

function DifficultyScreen({ value, onChange, onStart, onBack }) {
  return (
    <ScreenPage>
      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)', textAlign: 'center', margin: '0 0 4px' }}>싱글플레이</h1>
      <MS_HowTo />
      <PuzzlePicker value={value} onChange={onChange} />
      <div style={{ marginTop: 8 }}><PrimaryButton onClick={onStart}>시작</PrimaryButton></div>
      <PrimaryButton variant="ghost" onClick={onBack}>뒤로</PrimaryButton>
    </ScreenPage>
  );
}

Object.assign(window, { PrimaryButton, ScreenPage, MainScreen, CoinPill, useCoins, coinStatus, grantCoins, earnCoins, claimDailyCoins, DifficultyScreen, PuzzlePicker, SHAPE_OPTIONS, LEVEL_OPTIONS, DEFAULT_PUZZLE, puzzleLabel, shapeSizeLabel, roomPuzzle });
