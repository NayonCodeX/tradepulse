"use strict";
/* ================= Crypto order flow (Binance spot aggTrades) =================
   Real taker buy/sell aggression from Binance public spot data.
   Binance aggTrades: m=true means the buyer was the maker, so the taker
   sold (sell aggression); m=false means the taker bought (buy aggression).
   This is NOT Quotex order data — Quotex OTC does not publish such data. */
// ORDER_FLOW_PURE_START
function orderFlowBucketTrades(trades, candleMs) {
  const step = candleMs || 60000;
  const sorted = (Array.isArray(trades) ? trades.slice() : [])
    .filter(t => t && isFinite(+t.p) && isFinite(+t.q) && isFinite(+t.T))
    .sort((a, b) => (+a.T - +b.T) || ((+a.a || 0) - (+b.a || 0)));
  const byStart = new Map();
  for (const t of sorted) {
    const price = +t.p, qty = +t.q, time = +t.T;
    const start = Math.floor(time / step) * step;
    let c = byStart.get(start);
    if (!c) {
      c = { start, open: price, high: price, low: price, close: price,
            buyVol: 0, sellVol: 0, delta: 0, trades: 0 };
      byStart.set(start, c);
    }
    c.high = Math.max(c.high, price);
    c.low = Math.min(c.low, price);
    c.close = price;
    if (t.m === true) c.sellVol += qty; else c.buyVol += qty;
    c.trades++;
  }
  const candles = Array.from(byStart.values()).sort((a, b) => a.start - b.start);
  candles.forEach(c => { c.delta = c.buyVol - c.sellVol; });
  return candles;
}
function orderFlowDivergence(candles) {
  const rows = (Array.isArray(candles) ? candles : []).filter(c => c && c.trades > 0);
  if (rows.length < 4) return null;
  const latest = rows[rows.length - 1];
  const prev = rows.slice(Math.max(0, rows.length - 15), -1);
  if (prev.length < 3) return null;
  const prevHigh = Math.max.apply(null, prev.map(c => c.high));
  const prevLow = Math.min.apply(null, prev.map(c => c.low));
  if (latest.high > prevHigh && latest.delta < 0) return { type: 'bearish', candle: latest };
  if (latest.low < prevLow && latest.delta > 0) return { type: 'bullish', candle: latest };
  return null;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign(module.exports || {}, { orderFlowBucketTrades, orderFlowDivergence });
}
// ORDER_FLOW_PURE_END

let ofSymbol = 'BTCUSDT';
let ofTradesById = new Map();
let ofBackfilled = false;
let ofLoading = false;
let ofPendingInitial = false;
let ofRequestSeq = 0;
let ofLastOk = 0;
let ofError = false;
let ofIncomplete = false;

function ofDhakaTime(ms, withSeconds) {
  return new Intl.DateTimeFormat('bn-BD', {
    timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined, hour12: false
  }).format(new Date(ms));
}
function ofFmtVol(v, signed) {
  if (!isFinite(v)) return '—';
  const decimals = ofSymbol === 'BTCUSDT' ? 3 : 2;
  const txt = Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals
  });
  return (signed ? (v > 0 ? '+' : v < 0 ? '−' : '') : '') + txt;
}
function ofFmtPrice(v) {
  if (!isFinite(v)) return '—';
  return '$' + v.toLocaleString('en-US', {
    minimumFractionDigits: ofSymbol === 'BTCUSDT' ? 0 : 2,
    maximumFractionDigits: ofSymbol === 'BTCUSDT' ? 0 : 2
  });
}
function ofSetButtons() {
  const btc = $('ofBtnBTC'), eth = $('ofBtnETH');
  if (btc) btc.classList.toggle('of-off', ofSymbol !== 'BTCUSDT');
  if (eth) eth.classList.toggle('of-off', ofSymbol !== 'ETHUSDT');
}
function ofClearMetrics(message) {
  ['ofPrice', 'ofBuyVol', 'ofSellVol', 'ofDelta', 'ofBuyRatio', 'ofCumDelta']
    .forEach(id => { const el = $(id); if (el) el.textContent = '—'; });
  const bars = $('ofBars');
  if (bars) bars.innerHTML = '<div class="note">' + message + '</div>';
  const alert = $('ofDivergence');
  if (alert) { alert.className = 'of-alert'; alert.textContent = ''; }
}
function selectOrderFlowSymbol(symbol) {
  if (symbol === ofSymbol && ofBackfilled) return;
  ofSymbol = symbol;
  ofTradesById = new Map();
  ofBackfilled = false;
  ofLastOk = 0;
  ofError = false;
  ofIncomplete = false;
  ofRequestSeq++; // invalidate any in-flight request for the old symbol
  ofSetButtons();
  const status = $('ofStatus');
  if (status) status.textContent = 'Binance ডেটা আসছে…';
  ofClearMetrics('ডেটা আসছে…');
  fetchOrderFlow(true);
}
function ofMergeTrades(rows) {
  let maxId = -1;
  for (const t of rows) {
    if (!t || !isFinite(+t.a) || !isFinite(+t.T)) continue;
    ofTradesById.set(+t.a, t);
    if (+t.a > maxId) maxId = +t.a;
  }
  return maxId;
}
function ofPruneTrades() {
  const currentStart = Math.floor(Date.now() / 60000) * 60000;
  const oldest = currentStart - 14 * 60000;
  for (const [id, t] of ofTradesById) {
    if (+t.T < oldest) ofTradesById.delete(id);
  }
}
async function fetchOrderFlow(initial) {
  if (ofLoading) {
    if (initial) ofPendingInitial = true;
    return;
  }
  const seq = ++ofRequestSeq;
  const symbol = ofSymbol;
  ofLoading = true;
  try {
    let complete = false;
    if (initial || !ofBackfilled || ofTradesById.size === 0) {
      const end = Date.now();
      const start = Math.floor(end / 60000) * 60000 - 14 * 60000;
      let path = '/api/v3/aggTrades?symbol=' + symbol +
        '&startTime=' + start + '&endTime=' + end + '&limit=1000';
      for (let page = 0; page < 50; page++) {
        const rows = await binGet(path);
        if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
        if (!Array.isArray(rows)) throw new Error('Binance aggTrades unavailable');
        ofMergeTrades(rows);
        if (rows.length < 1000) { complete = true; break; }
        const last = rows[rows.length - 1];
        if (+last.T >= end) { complete = true; break; }
        path = '/api/v3/aggTrades?symbol=' + symbol + '&fromId=' + (+last.a + 1) + '&limit=1000';
      }
      ofBackfilled = complete;
      ofIncomplete = !complete;
    } else {
      let nextId = Math.max.apply(null, Array.from(ofTradesById.keys())) + 1;
      for (let page = 0; page < 20; page++) {
        const rows = await binGet('/api/v3/aggTrades?symbol=' + symbol +
          '&fromId=' + nextId + '&limit=1000');
        if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
        if (!Array.isArray(rows)) throw new Error('Binance aggTrades unavailable');
        const maxId = ofMergeTrades(rows);
        if (rows.length < 1000) { complete = true; break; }
        nextId = maxId + 1;
      }
      ofIncomplete = !complete;
    }
    if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
    ofPruneTrades();
    ofError = false;
    ofLastOk = Date.now();
    renderOrderFlow();
  } catch (e) {
    if (seq !== ofRequestSeq || symbol !== ofSymbol) return;
    ofError = true;
    renderOrderFlow();
  } finally {
    if (seq === ofRequestSeq) ofLoading = false;
    if (ofPendingInitial) {
      ofPendingInitial = false;
      ofLoading = false;
      fetchOrderFlow(true);
    }
  }
}
function renderOrderFlow() {
  const status = $('ofStatus');
  const trades = Array.from(ofTradesById.values());
  if (!trades.length) {
    if (status) status.textContent = ofError
      ? '⚠️ ডেটা আসছে না — Binance সংযোগ/ইন্টারনেট চেক করো।'
      : 'Binance ডেটা আসছে…';
    ofClearMetrics(ofError ? 'ডেটা আসছে না — কোনো সংখ্যা বানানো হচ্ছে না।' : 'ডেটা আসছে…');
    return;
  }

  const bucketed = orderFlowBucketTrades(trades, 60000);
  const byStart = new Map(bucketed.map(c => [c.start, c]));
  const currentStart = Math.floor(Date.now() / 60000) * 60000;
  const slots = [];
  for (let i = 14; i >= 0; i--) {
    const start = currentStart - i * 60000;
    slots.push(byStart.get(start) || {
      start, open: null, high: null, low: null, close: null,
      buyVol: 0, sellVol: 0, delta: 0, trades: 0
    });
  }
  const current = slots[slots.length - 1];
  const nonempty = slots.filter(c => c.trades > 0);
  const latest = nonempty[nonempty.length - 1];
  const cumDelta = slots.reduce((sum, c) => sum + c.delta, 0);
  const totalCurrent = current.buyVol + current.sellVol;
  const buyRatio = totalCurrent > 0 ? (current.buyVol / totalCurrent) * 100 : null;

  $('ofPrice').textContent = latest ? ofFmtPrice(latest.close) : '—';
  $('ofBuyVol').textContent = ofFmtVol(current.buyVol, false);
  $('ofSellVol').textContent = ofFmtVol(current.sellVol, false);
  const deltaEl = $('ofDelta');
  deltaEl.textContent = ofFmtVol(current.delta, true);
  deltaEl.className = 'of-value ' + (current.delta > 0 ? 'up' : current.delta < 0 ? 'down' : '');
  $('ofBuyRatio').textContent = buyRatio == null ? '—' : buyRatio.toFixed(1) + '%';
  const cumEl = $('ofCumDelta');
  cumEl.textContent = ofFmtVol(cumDelta, true);
  cumEl.className = 'of-value ' + (cumDelta > 0 ? 'up' : cumDelta < 0 ? 'down' : '');

  if (status) {
    if (ofError) {
      status.textContent = '⚠️ ডেটা আসছে না — শেষ আপডেট ' +
        (ofLastOk ? ofDhakaTime(ofLastOk, true) : '—') + ' (ঢাকা); পুরোনো সংখ্যা দেখানো হচ্ছে।';
    } else if (ofIncomplete) {
      status.textContent = '⚠️ ডেটা অসম্পূর্ণ — শেষ আপডেট ' + ofDhakaTime(ofLastOk, true) + ' (ঢাকা)।';
    } else {
      status.textContent = '✅ লাইভ · শেষ আপডেট ' + ofDhakaTime(ofLastOk, true) +
        ' (ঢাকা) · প্রতি ৫ সেকেন্ডে রিফ্রেশ';
    }
  }

  const divergence = orderFlowDivergence(slots);
  const alert = $('ofDivergence');
  if (alert) {
    if (divergence && divergence.type === 'bearish') {
      alert.className = 'of-alert show';
      alert.textContent = '⚠️ দাম আগের high ছাড়িয়েছে, কিন্তু এই ক্যান্ডেলের delta নেগেটিভ — বিক্রির চাপ বেশি, সাবধান। এটা আভাস মাত্র, নিশ্চয়তা না।';
    } else if (divergence && divergence.type === 'bullish') {
      alert.className = 'of-alert show';
      alert.textContent = '⚠️ দাম আগের low-এর নিচে গেছে, কিন্তু এই ক্যান্ডেলের delta পজিটিভ — কেনার চাপ আসছে, সাবধান। এটা আভাস মাত্র, নিশ্চয়তা না।';
    } else {
      alert.className = 'of-alert';
      alert.textContent = '';
    }
  }

  const bars = $('ofBars');
  if (bars) {
    bars.innerHTML = slots.slice().reverse().map(c => {
      const total = c.buyVol + c.sellVol;
      const buyPct = total > 0 ? (c.buyVol / total) * 100 : 50;
      const deltaClass = c.delta > 0 ? 'up' : c.delta < 0 ? 'down' : '';
      return '<div class="of-row">' +
        '<span class="of-time">' + ofDhakaTime(c.start, false) + '</span>' +
        '<span class="of-bar" title="Buy ' + ofFmtVol(c.buyVol, false) +
          ' · Sell ' + ofFmtVol(c.sellVol, false) + '">' +
          '<i style="width:' + buyPct.toFixed(1) + '%"></i></span>' +
        '<span class="of-delta ' + deltaClass + '">Δ ' + ofFmtVol(c.delta, true) + '</span>' +
        '<span class="of-price">' + (c.close == null ? '—' : ofFmtPrice(c.close)) + '</span>' +
        '</div>';
    }).join('');
  }
}

/* Delta bias for the expiry-verdict panel: sign of recent taker flow.
   Returns null when the symbol is not loaded or data is stale/missing —
   the verdict then simply ignores order flow instead of guessing. */
function orderFlowDeltaBias(symbol) {
  if (symbol !== ofSymbol) return null;
  if (!ofTradesById.size || !ofLastOk || Date.now() - ofLastOk > 20000) return null;
  const bucketed = orderFlowBucketTrades(Array.from(ofTradesById.values()), 60000);
  const currentStart = Math.floor(Date.now() / 60000) * 60000;
  const recent = bucketed.filter(c => c.start >= currentStart - 2 * 60000 && c.trades > 0);
  if (!recent.length) return null;
  let buy = 0, sell = 0;
  recent.forEach(c => { buy += c.buyVol; sell += c.sellVol; });
  const total = buy + sell;
  if (total <= 0) return null;
  const ratio = buy / total;
  const sign = ratio > 0.55 ? 1 : ratio < 0.45 ? -1 : 0;
  const strength = Math.min(1, Math.abs(ratio - 0.5) * 2.5);
  return { sign, strength, buyRatio: ratio * 100 };
}
