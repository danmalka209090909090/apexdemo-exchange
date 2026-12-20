import { BrokerAdapter } from './BrokerAdapter.js';

/**
 * Alpaca Paper / Live Adapter Scaffold.
 *
 * When you're ready to test your bot models against real market prices
 * without risking real money, connect an Alpaca Paper API account via
 * environment variables (NEVER hardcode or commit API keys!):
 *
 *   ALPACA_API_KEY=...
 *   ALPACA_SECRET_KEY=...
 *   ALPACA_BASE_URL=https://paper-api.alpaca.markets
 */
export class AlpacaPaperAdapter extends BrokerAdapter {
  constructor({
    apiKey = process.env.ALPACA_API_KEY,
    secretKey = process.env.ALPACA_SECRET_KEY,
    baseUrl = process.env.ALPACA_BASE_URL || 'https://paper-api.alpaca.markets',
    dataUrl = process.env.ALPACA_DATA_URL || 'https://data.alpaca.markets'
  } = {}) {
    super();
    this.apiKey = apiKey;
    this.secretKey = secretKey;
    this.baseUrl = baseUrl;
    this.dataUrl = dataUrl;
  }

  _headers() {
    if (!this.apiKey || !this.secretKey) {
      throw new Error('Missing ALPACA_API_KEY or ALPACA_SECRET_KEY in environment');
    }
    return {
      'APCA-API-KEY-ID': this.apiKey,
      'APCA-API-SECRET-KEY': this.secretKey,
      'Content-Type': 'application/json'
    };
  }

  async _request(url, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: { ...this._headers(), ...(options.headers || {}) }
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Alpaca HTTP ${res.status}: ${text}`);
    }
    return res.json();
  }

  async getSymbols() {
    const assets = await this._request(`${this.baseUrl}/v2/assets?status=active&asset_class=us_equity`);
    return assets.slice(0, 50).map(a => a.symbol);
  }

  async getQuote(symbol) {
    const q = await this._request(`${this.dataUrl}/v2/stocks/${symbol}/quotes/latest`);
    return {
      symbol,
      price: (q.quote.ap + q.quote.bp) / 2,
      ask: q.quote.ap,
      bid: q.quote.bp,
      timestamp: Date.parse(q.quote.t)
    };
  }

  async getCandles(symbol, timeframe = '5Min', limit = 100) {
    const data = await this._request(`${this.dataUrl}/v2/stocks/${symbol}/bars?timeframe=${timeframe}&limit=${limit}`);
    return (data.bars || []).map(b => ({
      t: Date.parse(b.t), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v
    }));
  }

  async placeOrder(order) {
    return this._request(`${this.baseUrl}/v2/orders`, {
      method: 'POST',
      body: JSON.stringify({
        symbol: order.symbol,
        qty: String(order.qty),
        side: order.side,
        type: order.orderType || 'market',
        limit_price: order.price ? String(order.price) : undefined,
        time_in_force: 'day'
      })
    });
  }

  async cancelOrder(orderId) {
    await this._request(`${this.baseUrl}/v2/orders/${orderId}`, { method: 'DELETE' });
    return { ok: true };
  }

  async getPortfolio() {
    const [acct, positions] = await Promise.all([
      this._request(`${this.baseUrl}/v2/account`),
      this._request(`${this.baseUrl}/v2/positions`)
    ]);
    return {
      env: this.baseUrl.includes('paper') ? 'sandbox' : 'live',
      equity: Number(acct.equity),
      cash: Number(acct.buying_power),
      positions: positions.map(p => ({
        key: p.symbol,
        kind: 'stock',
        symbol: p.symbol,
        qty: Number(p.qty),
        avgPrice: Number(p.avg_entry_price),
        mark: Number(p.current_price)
      }))
    };
  }
}
