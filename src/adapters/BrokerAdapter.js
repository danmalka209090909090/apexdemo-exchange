/**
 * Unified Broker Adapter Contract.
 * Every broker integration (MockExchange, Alpaca Paper, IBKR, Live)
 * implements this exact interface so bot strategy models never change.
 */

export class BrokerAdapter {
  async getSymbols() {
    throw new Error('Not implemented: getSymbols()');
  }

  async getQuote(_symbol) {
    throw new Error('Not implemented: getQuote(symbol)');
  }

  async getCandles(_symbol, _timeframe = '5m', _limit = 100) {
    throw new Error('Not implemented: getCandles(symbol, timeframe, limit)');
  }

  async getOptionsChain(_symbol, _days = 30) {
    throw new Error('Not implemented: getOptionsChain(symbol, days)');
  }

  /**
   * @param {{
   *   env?: 'sandbox' | 'live',
   *   kind: 'stock' | 'option',
   *   symbol: string,
   *   side: 'buy' | 'sell',
   *   orderType: 'market' | 'limit' | 'stop',
   *   qty: number,
   *   price?: number,
   *   option?: { type: 'call' | 'put', days: number, strike: number }
   * }} order
   */
  async placeOrder(_order) {
    throw new Error('Not implemented: placeOrder(order)');
  }

  async cancelOrder(_orderId) {
    throw new Error('Not implemented: cancelOrder(orderId)');
  }

  async getPortfolio(_env) {
    throw new Error('Not implemented: getPortfolio(env)');
  }
}
