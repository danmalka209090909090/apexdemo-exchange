/**
 * Broker-agnostic Strategy Runner with built-in safety guards:
 * - Always defaults to 'sandbox' environment.
 * - Enforces maxOrderUsd cap before placing any order.
 * - Never promises returns; logs transparent decisions and outcomes.
 */
export class StrategyRunner {
  constructor({ adapter, model, modelName, symbols, env = 'sandbox', maxOrderUsd = 2500 }) {
    this.adapter = adapter;
    this.model = model;
    this.modelName = modelName;
    this.symbols = symbols;
    this.env = env;
    this.maxOrderUsd = maxOrderUsd;
    this.log = [];
  }

  async runOnce() {
    const portfolio = await this.adapter.getPortfolio(this.env);
    const results = [];

    for (const symbol of this.symbols) {
      const candles = await this.adapter.getCandles(symbol, '5m', 80);
      const quote = await this.adapter.getQuote(symbol);
      const pos = portfolio.positions.find(p => p.kind === 'stock' && p.symbol === symbol);
      const qtyHeld = pos ? pos.qty : 0;

      const decision = this.model(candles, qtyHeld);
      let orderResult = null;

      if (decision.action === 'buy') {
        const qty = Math.floor(this.maxOrderUsd / quote.price);
        if (qty >= 1) {
          orderResult = await this.adapter.placeOrder({
            env: this.env,
            kind: 'stock',
            symbol,
            side: 'buy',
            orderType: 'market',
            qty
          });
        }
      } else if (decision.action === 'sell' && qtyHeld > 0) {
        orderResult = await this.adapter.placeOrder({
          env: this.env,
          kind: 'stock',
          symbol,
          side: 'sell',
          orderType: 'market',
          qty: qtyHeld
        });
      }

      const entry = {
        model: this.modelName,
        env: this.env,
        symbol,
        price: quote.price,
        action: decision.action,
        reason: decision.reason,
        executed: Boolean(orderResult?.ok)
      };
      this.log.push(entry);
      results.push(entry);
    }

    return results;
  }
}
