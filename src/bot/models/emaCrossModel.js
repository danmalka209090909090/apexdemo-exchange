import { calcEMA } from '../../core/indicators.js';

/**
 * Sample Momentum Model (EMA 9 / EMA 21 crossover).
 * Returns ONLY a decision: { action: 'buy' | 'sell' | 'hold', reason }.
 * Broker-agnostic: runs identically on Mock, Paper, or Live adapters.
 */
export function emaCrossModel(candles, positionQty = 0) {
  if (candles.length < 25) return { action: 'hold', reason: 'insufficient_data' };
  const closes = candles.map(c => c.c);
  const fast = calcEMA(closes, 9);
  const slow = calcEMA(closes, 21);
  const i = closes.length - 1;
  const prevFast = fast[i - 1];
  const prevSlow = slow[i - 1];
  const curFast = fast[i];
  const curSlow = slow[i];

  if (prevFast <= prevSlow && curFast > curSlow && positionQty <= 0) {
    return { action: 'buy', reason: `EMA9 crossed above EMA21 (${curFast.toFixed(2)} > ${curSlow.toFixed(2)})` };
  }
  if (prevFast >= prevSlow && curFast < curSlow && positionQty > 0) {
    return { action: 'sell', reason: `EMA9 crossed below EMA21 (${curFast.toFixed(2)} < ${curSlow.toFixed(2)})` };
  }
  return { action: 'hold', reason: `EMA9=${curFast.toFixed(2)}, EMA21=${curSlow.toFixed(2)}` };
}
