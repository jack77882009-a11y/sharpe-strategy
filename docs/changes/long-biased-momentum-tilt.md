# Change: long-biased multi-horizon momentum tilt

Replace/augment the strategy with cross-sectional 24h/72h/144h
volatility-normalised momentum, standardised across the eight symbols,
expressed as a long-biased tilt (base long + z-score overweight/
underweight), gross exposure normalised to 1.2, per-symbol cap 0.35,
and 12%/hour turnover smoothing to reduce fee, slippage and impact drag.

Rationale: in local regime-switching simulation, pure long-short and
fast-horizon variants lost money after costs; the slower long-biased
tilt stayed positive with costs doubled. Local simulation only — desk
generator and head comparison not available offline.
