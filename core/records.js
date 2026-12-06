(function (root) {
  function merge(prev, time, helped = false) {
    const num = v => (Number.isFinite(v) ? v : 0);
    const p = prev || {};
    const best = Number.isFinite(p.bestTime) ? p.bestTime : null;
    return {
      playCount: num(p.playCount) + 1,
      bestTime: helped ? best : best === null ? time : Math.min(best, time),
      totalTime: num(p.totalTime) + time,
    };
  }

  // key "<shape>-<size step>-<level>", e.g. "hex-2-3"; squares saved before shapes used "<n>-<level>" with n 5 / 7 / 10 / 15
  const recordKey = ({ shape, size, level }) => shape + '-' + size + '-' + level;
  const LEGACY = { 5: 1, 7: 2, 10: 3, 15: 4 };

  function combine(a, b) {
    const num = v => (Number.isFinite(v) ? v : 0);
    const bests = [a.bestTime, b.bestTime].filter(Number.isFinite);
    return {
      playCount: num(a.playCount) + num(b.playCount),
      bestTime: bests.length ? Math.min(...bests) : null,
      totalTime: num(a.totalTime) + num(b.totalTime),
    };
  }

  // returns the records under new keys, or null when nothing needs to move
  function migrate(records) {
    const r = records || {};
    const old = Object.keys(r).filter(k => /^\d+-\d$/.test(k) && LEGACY[k.split('-')[0]]);
    if (!old.length) return null;
    const out = {};
    for (const [k, v] of Object.entries(r)) if (!old.includes(k)) out[k] = v;
    for (const k of old) {
      const [n, level] = k.split('-');
      const key = recordKey({ shape: 'sq', size: LEGACY[n], level });
      out[key] = out[key] ? combine(out[key], r[k]) : r[k];
    }
    return out;
  }

  // drawn lines as hex, four edges per digit, so a solved board stays a short string
  function packLines(edges) {
    let out = '';
    for (let i = 0; i < edges.length; i += 4) {
      let n = 0;
      for (let j = 0; j < 4; j++) if (+edges[i + j] === 1) n |= 8 >> j;
      out += n.toString(16);
    }
    return out;
  }
  const unpackLines = (hex, count) => Array.from({ length: count }, (_, i) => (parseInt(hex[i >> 2] || '0', 16) >> (3 - (i & 3))) & 1);

  const HISTORY_CAP = 50;
  // one solved board: what is needed to draw it again, newest first, capped so the user document stays small
  function historyEntry(game, puzzle, time, helped, at) {
    return {
      at, shape: puzzle.shape, size: puzzle.size, level: puzzle.level, time, helped: !!helped,
      clues: Array.from(game.clues).join(''), lines: packLines(game.edges),
    };
  }
  const addHistory = (list, entry) => [entry, ...(Array.isArray(list) ? list : [])].slice(0, HISTORY_CAP);

  const api = { merge, recordKey, migrate, packLines, unpackLines, historyEntry, addHistory, HISTORY_CAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GameRecords = api;
})(typeof window !== 'undefined' ? window : globalThis);
