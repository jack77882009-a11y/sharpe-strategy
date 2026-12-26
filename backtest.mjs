// Local backtest on simulated regime-switching paths (NOT the desk's
// generator). Mirrors the public shape: 8 symbols, hourly bars, 168h
// warm-up + 504h scored, fees on turnover. Deterministic seed.
import { createStrategy } from "./strategy/index.js";

const SYMBOLS = ["cbBTC","SOL","WETH","JITOSOL","RAY","WIF","POPCAT","FARTCOIN"];
const BASE_VOL = [0.004,0.007,0.005,0.006,0.011,0.016,0.018,0.022];
const FEE = 0.0005; // 5bp per unit turnover (fee+slippage proxy)
const WARMUP = 168, SCORED = 504, PATHS = 64;

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rand) {
  let u = 0, v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function runPath(seed, feeMult = 1) {
  const rand = rng(seed);
  const strat = createStrategy();
  const price = SYMBOLS.map(() => 100);
  const drift = SYMBOLS.map(() => 0);
  let regime = 0, weights = Object.fromEntries(SYMBOLS.map((s) => [s, 0]));
  const rets = []; let grossSum = 0, turnSum = 0;
  for (let h = 0; h < WARMUP + SCORED; h++) {
    if (rand() < 0.01) { // regime switch: redraw drifts
      regime = Math.floor(rand() * 3);
      for (let i = 0; i < 8; i++)
        drift[i] = (regime === 0 ? 0.0006 : regime === 1 ? -0.0004 : 0) * (0.5 + rand());
    }
    const common = gauss(rand);
    const hour = {}; const assetRet = {};
    for (let i = 0; i < 8; i++) {
      const vol = BASE_VOL[i] * (regime === 2 ? 1.8 : 1);
      const r = drift[i] + vol * (0.6 * common + 0.8 * gauss(rand));
      price[i] *= Math.exp(r);
      hour[SYMBOLS[i]] = { close: price[i] };
      assetRet[SYMBOLS[i]] = Math.exp(r) - 1;
    }
    const next = strat.onBar(hour);
    if (h >= WARMUP) {
      let pnl = 0, turn = 0, gross = 0;
      for (const s of SYMBOLS) {
        pnl += weights[s] * assetRet[s];
        turn += Math.abs(next[s] - weights[s]);
        gross += Math.abs(next[s]);
      }
      rets.push(pnl - FEE * feeMult * turn);
      grossSum += gross; turnSum += turn;
    }
    weights = next;
  }
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length);
  return {
    sharpeHourly: sd > 0 ? mean / sd : 0,
    sharpeAnnualised: sd > 0 ? (mean / sd) * Math.sqrt(24 * 365) : 0,
    totalReturn: rets.reduce((a, b) => a + b, 0),
    meanGross: grossSum / rets.length,
    meanTurnover: turnSum / rets.length,
  };
}

for (const feeMult of [1, 2]) {
  const rs = Array.from({ length: PATHS }, (_, i) => runPath(1000 + i, feeMult));
  const avg = (k) => rs.reduce((a, r) => a + r[k], 0) / rs.length;
  const wins = rs.filter((r) => r.totalReturn > 0).length;
  console.log(`fee x${feeMult}: paths=${PATHS} scoredHours=${SCORED}`);
  console.log(`  mean Sharpe (hourly)     ${avg("sharpeHourly").toFixed(4)}`);
  console.log(`  mean Sharpe (annualised) ${avg("sharpeAnnualised").toFixed(2)}`);
  console.log(`  mean total return        ${(avg("totalReturn") * 100).toFixed(2)}%`);
  console.log(`  profitable paths         ${wins}/${PATHS}`);
  console.log(`  mean gross exposure      ${avg("meanGross").toFixed(3)}`);
  console.log(`  mean hourly turnover     ${avg("meanTurnover").toFixed(4)}`);
}
console.log("OK: strategy ran without errors on all paths.");
