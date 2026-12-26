// Sharpe-climb desk strategy (plain JS, deterministic, no clock or RNG calls).
// Interface (per public campaign guide): export createStrategy() returning
// { onBar(hour) }, where hour maps symbol -> hourly bar { close, ... } and
// onBar returns target weights per symbol, each within [-1, 1].
//
// Idea: cross-sectional multi-horizon momentum, volatility-scaled, with
// turnover smoothing. Synthetic regime-switching paths reward trend
// persistence and punish churn (fees + slippage + price impact), so the
// strategy (a) blends 24h/72h/144h log-momentum, (b) standardises scores
// cross-sectionally so only relative strength matters, (c) sizes inversely
// to EWMA volatility, (d) moves only part-way to target each hour to cut
// turnover, and (e) keeps gross exposure near a fixed level so the
// mean-gross-exposure gate (>= 0.5) is comfortably met.

const SYMBOLS = [
  "cbBTC", "SOL", "WETH", "JITOSOL", "RAY", "WIF", "POPCAT", "FARTCOIN",
];
const HORIZONS = [
  { lag: 24, weight: 0.35 },
  { lag: 72, weight: 0.40 },
  { lag: 144, weight: 0.25 },
];
const MAX_HISTORY = 192;
const TARGET_GROSS = 1.2; // sum |weights|
const MAX_WEIGHT = 0.35;
const SMOOTHING = 0.12; // fraction of the way to target per hour
const VOL_HALFLIFE = 48; // hours

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function createStrategy() {
  const closes = new Map(SYMBOLS.map((s) => [s, []]));
  const ewmaVar = new Map(SYMBOLS.map((s) => [s, 0]));
  const prevClose = new Map();
  const current = {};
  for (const s of SYMBOLS) current[s] = 0;
  let bars = 0;

  function momentumScore(symbol) {
    const series = closes.get(symbol);
    const n = series.length;
    if (n < 8) return null;
    const last = series[n - 1];
    let score = 0;
    let used = 0;
    for (const { lag, weight } of HORIZONS) {
      if (n > lag) {
        const past = series[n - 1 - lag];
        if (past > 0 && last > 0) {
          // Scale by sqrt(lag) so horizons are comparable per unit time.
          score += (weight * Math.log(last / past)) / Math.sqrt(lag);
          used += weight;
        }
      }
    }
    if (used === 0) return null;
    const vol = Math.sqrt(Math.max(ewmaVar.get(symbol), 1e-10));
    // Volatility-normalised momentum (a t-stat-like signal), squashed.
    return Math.tanh((score / used) / (vol + 1e-9) / 2);
  }

  return {
    onBar(hour) {
      bars += 1;
      const alpha = 1 - Math.pow(0.5, 1 / VOL_HALFLIFE);
      for (const s of SYMBOLS) {
        const bar = hour ? hour[s] : null;
        const close = bar && typeof bar.close === "number" ? bar.close : null;
        if (close === null || !(close > 0)) continue;
        const prev = prevClose.get(s);
        if (prev && prev > 0) {
          const r = Math.log(close / prev);
          ewmaVar.set(s, (1 - alpha) * ewmaVar.get(s) + alpha * r * r);
        }
        prevClose.set(s, close);
        const series = closes.get(s);
        series.push(close);
        if (series.length > MAX_HISTORY) series.shift();
      }

      // Warm-up: hold a small equal-weight book so exposure is never zero
      // once scoring starts, then hand over to the signal.
      const scores = new Map();
      for (const s of SYMBOLS) {
        const sc = momentumScore(s);
        if (sc !== null) scores.set(s, sc);
      }

      const target = {};
      if (scores.size < 4) {
        for (const s of SYMBOLS) target[s] = TARGET_GROSS / SYMBOLS.length;
      } else {
        const values = [...scores.values()];
        const mean = values.reduce((a, b) => a + b, 0) / values.length;
        const sd = Math.sqrt(
          values.reduce((a, b) => a + (b - mean) * (b - mean), 0) /
            values.length,
        ) || 1;
        let gross = 0;
        const raw = {};
        for (const s of SYMBOLS) {
          if (!scores.has(s)) {
            raw[s] = 0;
            continue;
          }
          const z = (scores.get(s) - mean) / sd;
          // Long-biased tilt: base long exposure plus overweight relative
          // winners / underweight (rarely short) relative losers. Pure
          // long-short momentum bled fees and short-side drift in local
          // simulation; the tilt keeps gross exposure with less churn.
          raw[s] = 0.4 + clamp(z, -1.0, 1.5);
          gross += Math.abs(raw[s]);
        }
        if (gross === 0) {
          for (const s of SYMBOLS) target[s] = TARGET_GROSS / SYMBOLS.length;
        } else {
          for (const s of SYMBOLS) {
            target[s] = clamp(
              (raw[s] / gross) * TARGET_GROSS,
              -MAX_WEIGHT,
              MAX_WEIGHT,
            );
          }
        }
      }

      // Turnover smoothing: glide toward target instead of jumping.
      const out = {};
      for (const s of SYMBOLS) {
        current[s] += SMOOTHING * (target[s] - current[s]);
        out[s] = clamp(current[s], -1, 1);
      }
      return out;
    },
  };
}

export default createStrategy;
