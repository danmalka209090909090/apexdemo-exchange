/**
 * Pure Black-Scholes-Merton pricing, Greeks, and Put-Call Parity verifier.
 */

export function normPdf(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

// Abramowitz & Stegun approximation for standard normal CDF
export function normCdf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * ax);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return 0.5 * (1 + sign * erf);
}

export function blackScholes(S, K, T, r, sigma, type) {
  if (type !== 'call' && type !== 'put') {
    throw new Error(`Invalid option type: ${type}`);
  }
  const safeT = Math.max(T, 1 / 36500);
  const safeSigma = Math.max(sigma, 0.05);
  const sqrtT = Math.sqrt(safeT);
  const d1 = (Math.log(S / K) + (r + 0.5 * safeSigma * safeSigma) * safeT) / (safeSigma * sqrtT);
  const d2 = d1 - safeSigma * sqrtT;
  const pdf = normPdf(d1);
  const disc = Math.exp(-r * safeT);

  let price;
  let delta;
  let thetaAnnual;

  if (type === 'call') {
    price = S * normCdf(d1) - K * disc * normCdf(d2);
    delta = normCdf(d1);
    thetaAnnual = -(S * pdf * safeSigma) / (2 * sqrtT) - r * K * disc * normCdf(d2);
  } else {
    price = K * disc * normCdf(-d2) - S * normCdf(-d1);
    delta = normCdf(d1) - 1;
    thetaAnnual = -(S * pdf * safeSigma) / (2 * sqrtT) + r * K * disc * normCdf(-d2);
  }

  return {
    price: Math.max(0.01, price),
    delta,
    gamma: pdf / (S * safeSigma * sqrtT),
    theta: thetaAnnual / 365, // per calendar day
    vega: (S * pdf * sqrtT) / 100 // per 1% IV change
  };
}

export function verifyPutCallParity(S, K, T, r, sigma) {
  const call = blackScholes(S, K, T, r, sigma, 'call').price;
  const put = blackScholes(S, K, T, r, sigma, 'put').price;
  const lhs = call - put;
  const rhs = S - K * Math.exp(-r * T);
  const diff = Math.abs(lhs - rhs);
  return { ok: diff < 0.02, call, put, lhs, rhs, diff };
}
