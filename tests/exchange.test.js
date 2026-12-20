import test from 'node:test';
import assert from 'node:assert/strict';
import { blackScholes, verifyPutCallParity } from '../src/core/blackScholes.js';
import { calcEMA, calcBollinger, calcRSI } from '../src/core/indicators.js';
import { MockExchangeAdapter } from '../src/adapters/MockExchangeAdapter.js';
import { StrategyRunner } from '../src/bot/StrategyRunner.js';
import { emaCrossModel } from '../src/bot/models/emaCrossModel.js';
import { meanReversionModel } from '../src/bot/models/meanReversionModel.js';

test('Black-Scholes satisfies Put-Call Parity across strikes and expirations', () => {
  for (const [S, K, days, sigma] of [
    [138.4, 140, 30, 0.44],
    [248.2, 240, 60, 0.24],
    [412.6, 420, 14, 0.62],
    [598.3, 600, 90, 0.14]
  ]) {
    const res = verifyPutCallParity(S, K, days / 365, 0.042, sigma);
    assert.equal(res.ok, true, `Parity failed for S=${S}, K=${K}: diff=${res.diff}`);
    assert.ok(res.diff < 0.01);
  }
  const c = blackScholes(100, 100, 30 / 365, 0.042, 0.3, 'call');
  const p = blackScholes(100, 100, 30 / 365, 0.042, 0.3, 'put');
  assert.ok(c.delta > 0 && c.delta < 1);
  assert.ok(p.delta < 0 && p.delta > -1);
  assert.ok(c.gamma > 0 && c.vega > 0 && c.theta < 0);
});

test('Technical indicators compute expected ranges', () => {
  const prices = Array.from({ length: 40 }, (_, i) => 100 + i * 0.5);
  const ema9 = calcEMA(prices, 9);
  assert.equal(ema9[7], null);
  assert.ok(ema9[39] > ema9[20]);

  const bb = calcBollinger(prices, 20, 2);
  assert.ok(bb.upper[39] > bb.mid[39] && bb.mid[39] > bb.lower[39]);

  const rsi = calcRSI(prices, 14);
  assert.equal(rsi[39], 100);
});

test('MockExchangeAdapter keeps Live and Sandbox completely isolated', async () => {
  const ex = new MockExchangeAdapter({ initialCash: 100000, seed: 7 });

  // Buy stock + option in sandbox
  const sBuy = await ex.placeOrder({ env: 'sandbox', kind: 'stock', symbol: 'NVDA', side: 'buy', orderType: 'market', qty: 10 });
  assert.equal(sBuy.ok, true);

  const chain = await ex.getOptionsChain('NVDA', 30);
  const oBuy = await ex.placeOrder({
    env: 'sandbox',
    kind: 'option',
    symbol: 'NVDA',
    side: 'buy',
    orderType: 'market',
    qty: 2,
    option: { type: 'call', days: 30, strike: chain.atm }
  });
  assert.equal(oBuy.ok, true);

  // Verify live is untouched
  const live = await ex.getPortfolio('live');
  assert.equal(live.cash, 100000);
  assert.equal(live.positions.length, 0);

  // Verify accounting sanity check in sandbox
  const sanity = await ex.runSanityCheck('NVDA', 'sandbox');
  assert.equal(sanity.ok, true);
  assert.equal(sanity.equityDiff, 0);

  // Buy in live, clone to sandbox, mutate sandbox, confirm live stays unchanged
  await ex.placeOrder({ env: 'live', kind: 'stock', symbol: 'AAPL', side: 'buy', orderType: 'market', qty: 5 });
  ex.cloneLiveToSandbox();
  await ex.placeOrder({ env: 'sandbox', kind: 'stock', symbol: 'AAPL', side: 'buy', orderType: 'market', qty: 3 });

  const liveFinal = await ex.getPortfolio('live');
  const sandFinal = await ex.getPortfolio('sandbox');
  assert.equal(liveFinal.positions[0].qty, 5);
  assert.equal(sandFinal.positions[0].qty, 8);
});

test('StrategyRunner runs decoupled models safely in Sandbox', async () => {
  const adapter = new MockExchangeAdapter({ initialCash: 100000, seed: 123 });
  const r1 = new StrategyRunner({
    adapter, model: emaCrossModel, modelName: 'EMA-Cross',
    symbols: ['NVDA', 'SPY'], env: 'sandbox', maxOrderUsd: 2000
  });
  const r2 = new StrategyRunner({
    adapter, model: meanReversionModel, modelName: 'RSI-Rev',
    symbols: ['AAPL'], env: 'sandbox', maxOrderUsd: 2000
  });

  for (let i = 0; i < 15; i++) {
    adapter.step();
    await r1.runOnce();
    await r2.runOnce();
  }

  const live = await adapter.getPortfolio('live');
  assert.equal(live.cash, 100000);
  assert.equal(live.positions.length, 0);
  assert.ok(r1.log.length === 30);
  assert.ok(r2.log.length === 15);
});
