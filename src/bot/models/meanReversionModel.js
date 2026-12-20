import { calcRSI } from '../../core/indicators.js';

/**
 * Sample Mean-Reversion Model (RSI 14 oversold/overbought).
 * Returns ONLY a decision: { action: 'buy' | 'sell' | 'hold', reason }.
 */
export function meanReversionModel(candles, positionQty = 0, { buyBelow = 32, sellAbove = 68 } = {}) {
  if (candles.length < 20) return { action: 'hold', reason: 'insufficient_data' };
  const closes = candles.map(c => c.c);
  const rsi = calcRSI(closes, 14);
  const val = rsi[rsi.length - 1];
  if (val === null) return { action: 'hold', reason: 'rsi_warming_up' };

  if (val <= buyBelow && positionQty <= 0) {
    return { action: 'buy', reason: `RSI oversold (${val.toFixed(1)} <= ${buyBelow})` };
  }
  if (val >= sellAbove && positionQty > 0) {
    return { action: 'sell', reason: `RSI overbought (${val.toFixed(1)} >= ${sellAbove})` };
  }
  return { action: 'hold', reason: `RSI=${val.toFixed(1)}` };
}
