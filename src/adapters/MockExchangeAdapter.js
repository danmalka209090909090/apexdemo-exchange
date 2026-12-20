import { BrokerAdapter } from './BrokerAdapter.js';
import { blackScholes, verifyPutCallParity } from '../core/blackScholes.js';

const DEFAULT_INITIAL_CASH = 100000;
const RISK_FREE_RATE = 0.042;

const DEFAULT_UNIVERSE = [
  { symbol: 'NVDA', price: 138.40, iv: 0.44, vol: 0.011 },
  { symbol: 'AAPL', price: 248.20, iv: 0.24, vol: 0.0065 },
  { symbol: 'TSLA', price: 412.60, iv: 0.62, vol: 0.016 },
  { symbol: 'MSFT', price: 438.90, iv: 0.23, vol: 0.006 },
  { symbol: 'META', price: 618.50, iv: 0.36, vol: 0.0095 },
  { symbol: 'AMZN', price: 224.80, iv: 0.30, vol: 0.008 },
  { symbol: 'SPY',  price: 598.30, iv: 0.14, vol: 0.004 },
  { symbol: 'QQQ',  price: 521.40, iv: 0.18, vol: 0.0055 }
];

function strikeStep(price) {
  if (price < 50) return 1;
  if (price < 150) return 2.5;
  if (price < 350) return 5;
  return 10;
}

function makeEmptyAccount(initialCash) {
  return {
    cash: initialCash,
    realizedPnl: 0,
    totalFees: 0,
    positions: [],
    orders: [],
    trades: [],
    idSeq: 100
  };
}

function makeOptionKey(symbol, type, days, strike) {
  return `${symbol}_${type.toUpperCase()}_${days}D_${strike}`;
}

// Simple deterministic PRNG for reproducible tests
function createRng(seed = null) {
  if (seed === null) return Math.random;
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/**
 * Dual-environment (live / sandbox) dry mock exchange implementing BrokerAdapter.
 * Keeps Live and Sandbox state strictly isolated in memory.
 */
export class MockExchangeAdapter extends BrokerAdapter {
  constructor({ initialCash = DEFAULT_INITIAL_CASH, seed = null, useSlippage = true } = {}) {
    super();
    this.initialCash = initialCash;
    this.useSlippage = useSlippage;
    this.rng = createRng(seed);
    this.env = 'sandbox'; // Safe default!
    this.simTime = Date.now();
    this.assets = {};
    this.accounts = {
      live: makeEmptyAccount(initialCash),
      sandbox: makeEmptyAccount(initialCash)
    };
    this._initAssets();
  }

  _randNorm() {
    let u = 0;
    let v = 0;
    while (u === 0) u = this.rng();
    while (v === 0) v = this.rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  _initAssets() {
    for (const def of DEFAULT_UNIVERSE) {
      const candles = [];
      let p = def.price * (0.96 + this.rng() * 0.08);
      for (let i = 0; i < 120; i++) {
        const drift = (def.price - p) * 0.04;
        const delta = p * (def.vol * this._randNorm() * 0.85) + drift;
        const open = p;
        const close = Math.max(1, +(open + delta).toFixed(2));
        const high = +(Math.max(open, close) + Math.abs(this._randNorm()) * open * def.vol * 0.45).toFixed(2);
        const low = Math.max(0.5, +(Math.min(open, close) - Math.abs(this._randNorm()) * open * def.vol * 0.45).toFixed(2));
        candles.push({
          t: this.simTime - (120 - i) * 300000,
          o: open,
          h: high,
          l: low,
          c: close,
          v: Math.round(100000 + this.rng() * 350000)
        });
        p = close;
      }
      this.assets[def.symbol] = {
        ...def,
        price: candles[candles.length - 1].c,
        candles
      };
    }
  }

  setEnv(env) {
    if (env !== 'live' && env !== 'sandbox') throw new Error(`Invalid env: ${env}`);
    this.env = env;
  }

  getEnv() {
    return this.env;
  }

  cloneLiveToSandbox() {
    this.accounts.sandbox = JSON.parse(JSON.stringify(this.accounts.live));
  }

  step() {
    this.simTime += 300000;
    for (const a of Object.values(this.assets)) {
      const pct = a.vol * 0.55 * this._randNorm();
      const open = a.price;
      const close = Math.max(2, +(open * (1 + pct)).toFixed(2));
      const high = +(Math.max(open, close) * (1 + Math.abs(pct) * 0.35)).toFixed(2);
      const low = Math.max(1, +(Math.min(open, close) * (1 - Math.abs(pct) * 0.35)).toFixed(2));
      a.price = close;
      a.candles.push({ t: this.simTime, o: open, h: high, l: low, c: close, v: Math.round(120000 + this.rng() * 250000) });
      if (a.candles.length > 250) a.candles.shift();
    }
  }

  _optionQuote(symbol, type, days, strike) {
    const a = this.assets[symbol];
    if (!a) return null;
    const S = a.price;
    const T = Math.max(days, 1) / 365;
    const bs = blackScholes(S, strike, T, RISK_FREE_RATE, a.iv, type);
    const halfSpread = Math.max(0.01, +(bs.price * 0.025 + 0.01).toFixed(2));
    const bid = Math.max(0.01, +(bs.price - halfSpread).toFixed(2));
    const ask = +(bs.price + halfSpread).toFixed(2);
    return {
      symbol, type, days, strike, spot: S, iv: a.iv,
      bid, ask, mid: +((bid + ask) / 2).toFixed(2),
      delta: bs.delta, gamma: bs.gamma, theta: bs.theta, vega: bs.vega
    };
  }

  _calcFees(kind, qty, refPrice, side) {
    if (!this.useSlippage) return { fee: 0, execPrice: refPrice };
    if (kind === 'option') {
      const fee = +(qty * 0.65).toFixed(2);
      const slip = Math.max(0.01, +(refPrice * 0.008).toFixed(2));
      return { fee, execPrice: Math.max(0.01, +(refPrice + (side === 'buy' ? slip : -slip)).toFixed(2)) };
    }
    const fee = +(Math.min(1.5, qty * 0.005)).toFixed(2);
    const slip = +(refPrice * 0.0004).toFixed(3);
    return { fee, execPrice: Math.max(0.01, +(refPrice + (side === 'buy' ? slip : -slip)).toFixed(2)) };
  }

  async getSymbols() {
    return Object.keys(this.assets);
  }

  async getQuote(symbol) {
    const a = this.assets[symbol];
    if (!a) throw new Error(`Unknown symbol: ${symbol}`);
    return { symbol, price: a.price, iv: a.iv, timestamp: this.simTime };
  }

  async getCandles(symbol, _timeframe = '5m', limit = 100) {
    const a = this.assets[symbol];
    if (!a) throw new Error(`Unknown symbol: ${symbol}`);
    return a.candles.slice(-limit).map(c => ({ ...c }));
  }

  async getOptionsChain(symbol, days = 30) {
    const a = this.assets[symbol];
    if (!a) throw new Error(`Unknown symbol: ${symbol}`);
    const step = strikeStep(a.price);
    const atm = Math.round(a.price / step) * step;
    const strikes = [];
    for (let i = -4; i <= 4; i++) strikes.push(+(atm + i * step).toFixed(2));
    return {
      symbol,
      days,
      atm,
      calls: strikes.map(k => this._optionQuote(symbol, 'call', days, k)),
      puts: strikes.map(k => this._optionQuote(symbol, 'put', days, k))
    };
  }

  async placeOrder(order) {
    const targetEnv = (order.env === 'live' || order.env === 'sandbox') ? order.env : this.env;
    const acc = this.accounts[targetEnv];
    const qty = Math.floor(Number(order.qty));
    if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: 'Quantity must be positive' };
    const a = this.assets[order.symbol];
    if (!a) return { ok: false, error: `Unknown symbol: ${order.symbol}` };

    const kind = order.kind || 'stock';
    const mult = kind === 'option' ? 100 : 1;
    let refPrice = a.price;
    if (kind === 'option') {
      const q = this._optionQuote(order.symbol, order.option.type, order.option.days, order.option.strike);
      refPrice = order.side === 'buy' ? q.ask : q.bid;
    }

    if (order.orderType && order.orderType !== 'market') {
      acc.idSeq += 1;
      const pending = {
        id: `ORD-${acc.idSeq}`,
        env: targetEnv,
        ...order,
        kind,
        qty,
        createdAt: this.simTime
      };
      acc.orders.push(pending);
      return { ok: true, order: pending };
    }

    const { fee, execPrice } = this._calcFees(kind, qty, refPrice, order.side);
    const key = kind === 'stock'
      ? order.symbol
      : makeOptionKey(order.symbol, order.option.type, order.option.days, order.option.strike);
    const signedQty = order.side === 'buy' ? qty : -qty;
    const notional = execPrice * qty * mult;
    const existing = acc.positions.find(p => p.key === key);

    if (order.side === 'buy' && (!existing || existing.qty >= 0) && acc.cash < notional + fee) {
      return { ok: false, error: 'Insufficient buying power' };
    }

    acc.cash += order.side === 'buy' ? -(notional + fee) : (notional - fee);
    acc.totalFees += fee;

    let realizedPnl = 0;
    if (!existing) {
      acc.positions.push({
        key, kind, symbol: order.symbol, qty: signedQty, avgPrice: execPrice,
        option: order.option ? { ...order.option } : undefined
      });
    } else {
      const sameDir = (existing.qty > 0 && signedQty > 0) || (existing.qty < 0 && signedQty < 0);
      if (sameDir) {
        const totalAbs = Math.abs(existing.qty) + Math.abs(signedQty);
        existing.avgPrice = +(((Math.abs(existing.qty) * existing.avgPrice) + (Math.abs(signedQty) * execPrice)) / totalAbs).toFixed(2);
        existing.qty += signedQty;
      } else {
        const closingQty = Math.min(Math.abs(existing.qty), Math.abs(signedQty));
        const dir = existing.qty > 0 ? 1 : -1;
        realizedPnl = +((execPrice - existing.avgPrice) * closingQty * mult * dir - fee).toFixed(2);
        acc.realizedPnl += realizedPnl;
        const remainder = existing.qty + signedQty;
        if (remainder === 0) acc.positions = acc.positions.filter(p => p.key !== key);
        else {
          if ((remainder > 0 && existing.qty < 0) || (remainder < 0 && existing.qty > 0)) {
            existing.avgPrice = execPrice;
          }
          existing.qty = remainder;
        }
      }
    }

    acc.idSeq += 1;
    const trade = {
      id: `TRD-${acc.idSeq}`,
      env: targetEnv,
      time: this.simTime,
      kind,
      symbol: order.symbol,
      side: order.side,
      qty,
      price: execPrice,
      fee,
      realizedPnl: realizedPnl !== 0 ? realizedPnl : null,
      option: order.option ? { ...order.option } : undefined
    };
    acc.trades.unshift(trade);
    return { ok: true, trade };
  }

  async cancelOrder(orderId, env = this.env) {
    const acc = this.accounts[env];
    acc.orders = acc.orders.filter(o => o.id !== orderId);
    return { ok: true };
  }

  async getPortfolio(targetEnv = this.env) {
    const acc = this.accounts[targetEnv];
    let stockValue = 0;
    let optionValue = 0;
    const positions = acc.positions.map(p => {
      const mark = p.kind === 'stock'
        ? this.assets[p.symbol].price
        : this._optionQuote(p.symbol, p.option.type, p.option.days, p.option.strike).mid;
      const mult = p.kind === 'option' ? 100 : 1;
      const mv = mark * p.qty * mult;
      if (p.kind === 'stock') stockValue += mv; else optionValue += mv;
      return { ...p, mark, marketValue: +mv.toFixed(2) };
    });
    const equity = +(acc.cash + stockValue + optionValue).toFixed(2);
    return {
      env: targetEnv,
      equity,
      cash: +acc.cash.toFixed(2),
      stockValue: +stockValue.toFixed(2),
      optionValue: +optionValue.toFixed(2),
      realizedPnl: +acc.realizedPnl.toFixed(2),
      totalFees: +acc.totalFees.toFixed(2),
      positions,
      openOrders: acc.orders.map(o => ({ ...o })),
      tradesCount: acc.trades.length
    };
  }

  async runSanityCheck(symbol = 'NVDA', env = this.env) {
    const p = await this.getPortfolio(env);
    const expectedEq = +(p.cash + p.stockValue + p.optionValue).toFixed(2);
    const eqDiff = Math.abs(p.equity - expectedEq);
    const a = this.assets[symbol];
    const K = Math.round(a.price / strikeStep(a.price)) * strikeStep(a.price);
    const parity = verifyPutCallParity(a.price, K, 30 / 365, RISK_FREE_RATE, a.iv);
    const isoOk = this.accounts.live !== this.accounts.sandbox;
    return {
      ok: eqDiff <= 0.01 && parity.ok && isoOk,
      equityDiff: +eqDiff.toFixed(4),
      parityDiff: +parity.diff.toFixed(4),
      isolationOk: isoOk
    };
  }
}
