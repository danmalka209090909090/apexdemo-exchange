import { MockExchangeAdapter } from '../adapters/MockExchangeAdapter.js';
import { StrategyRunner } from './StrategyRunner.js';
import { emaCrossModel } from './models/emaCrossModel.js';
import { meanReversionModel } from './models/meanReversionModel.js';

/**
 * Dry-run demo comparing two models safely in Sandbox.
 * Run with: npm run demo-bot
 */
async function main() {
  const symbols = ['NVDA', 'AAPL', 'SPY'];
  const adapter = new MockExchangeAdapter({ initialCash: 100000, seed: 42 });

  const momentumBot = new StrategyRunner({
    adapter,
    model: emaCrossModel,
    modelName: 'EMA-Cross',
    symbols,
    env: 'sandbox',
    maxOrderUsd: 3000
  });

  const reversionBot = new StrategyRunner({
    adapter,
    model: meanReversionModel,
    modelName: 'RSI-Reversion',
    symbols,
    env: 'sandbox',
    maxOrderUsd: 3000
  });

  console.log('Running 25 simulated bars in SANDBOX (Live stays untouched)...');
  for (let i = 0; i < 25; i++) {
    adapter.step();
    await momentumBot.runOnce();
    await reversionBot.runOnce();
  }

  const live = await adapter.getPortfolio('live');
  const sand = await adapter.getPortfolio('sandbox');
  const sanity = await adapter.runSanityCheck('NVDA', 'sandbox');

  console.log('LIVE    :', { equity: live.equity, cash: live.cash, positions: live.positions.length });
  console.log('SANDBOX :', { equity: sand.equity, cash: sand.cash, trades: sand.tradesCount, fees: sand.totalFees, realizedPnl: sand.realizedPnl });
  console.log('SANITY  :', sanity);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
