(function (root) {
  function merge(prev, time, mistakes, helped = false) {
    const num = v => (Number.isFinite(v) ? v : 0);
    const p = prev || {};
    const best = Number.isFinite(p.bestTime) ? p.bestTime : null;
    return {
      playCount: num(p.playCount) + 1,
      bestTime: helped ? best : best === null ? time : Math.min(best, time),
      totalTime: num(p.totalTime) + time,
      totalMistakes: num(p.totalMistakes) + mistakes,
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
      totalMistakes: num(a.totalMistakes) + num(b.totalMistakes),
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

  const api = { merge, recordKey, migrate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GameRecords = api;
})(typeof window !== 'undefined' ? window : globalThis);
