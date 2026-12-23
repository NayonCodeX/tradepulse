"use strict";
/* TradePulse v19 Pro module — additive. Quotex only, no SL/TP, no guarantee,
   no fake data: every number comes from the app's own live candles/history,
   or shows "—" / honest "ডেটা নেই". No API keys here; OTCharts key stays in
   localStorage and is only sent to OTCharts by app.js. */
(function () {
  var $p = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v, d) { return v == null || isNaN(v) ? '—' : (+v).toFixed(d == null ? 2 : d); }

  /* ---------- Performance: dedupe identical in-flight GETs ---------- */
  if (window.fetch && !window.__tpFetchDedupe) {
    window.__tpFetchDedupe = true;
    var origFetch = window.fetch.bind(window), inflight = {};
    window.fetch = function (input, init) {
      var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (method !== 'GET' || !url) return origFetch(input, init);
      if (inflight[url]) return inflight[url].then(function (r) { return r.clone(); });
      var p = origFetch(input, init);
      inflight[url] = p;
      var clear = function () { delete inflight[url]; };
      p.then(clear, clear);
      return p.then(function (r) { return r.clone(); });
    };
  }

  /* ---------- Pro analysis: EMA 9/21/50/200, trend, volatility, S/R ---------- */
  function emaLast(closes, n) {
    if (!closes || closes.length < n) return null;
    var k = 2 / (n + 1), e = closes.slice(0, n).reduce(function (a, b) { return a + b; }, 0) / n;
    for (var i = n; i < closes.length; i++) e = closes[i] * k + e * (1 - k);
    return e;
  }
  function proStats(cs) {
    if (!cs || cs.length < 30) return null;
    var closes = cs.map(function (c) { return c.c; }), last = closes[closes.length - 1];
    var e9 = emaLast(closes, 9), e21 = emaLast(closes, 21), e50 = emaLast(closes, 50), e200 = emaLast(closes, 200);
    var stack = [e9, e21, e50, e200].filter(function (x) { return x != null; });
    var bullStack = stack.length > 1 && stack.every(function (x, i) { return i === 0 || stack[i - 1] > x; });
    var bearStack = stack.length > 1 && stack.every(function (x, i) { return i === 0 || stack[i - 1] < x; });
    var atr = 0; for (var i = closes.length - 14; i < closes.length; i++) atr += Math.abs(closes[i] - closes[i - 1]);
    atr /= 13;
    var hi = Math.max.apply(null, cs.slice(-50).map(function (c) { return c.h; }));
    var lo = Math.min.apply(null, cs.slice(-50).map(function (c) { return c.l; }));
    var adxVal = null; try { var a = (typeof adx === 'function') ? adx(cs) : null; adxVal = a && a.adx; } catch (e) {}
    var rsiVal = null; try { rsiVal = (typeof rsi === 'function') ? rsi(closes) : null; } catch (e) {}
    var macdBull = null; try { macdBull = (typeof macd === 'function') ? macd(closes).bull : null; } catch (e) {}
    return { last: last, e9: e9, e21: e21, e50: e50, e200: e200, bullStack: bullStack, bearStack: bearStack,
      atrPct: last ? atr / last * 100 : null, support: lo, resistance: hi, adx: adxVal, rsi: rsiVal, macdBull: macdBull,
      trend: bullStack ? 'আপট্রেন্ড ▲' : bearStack ? 'ডাউনট্রেন্ড ▼' : 'মিশ্র / রেঞ্জ' };
  }
  function histWinRate() {
    try {
      var h = (typeof loadHistory === 'function') ? loadHistory() : [];
      var done = h.filter(function (x) { return x && (x.result === 'WIN' || x.result === 'LOSS'); });
      if (done.length < 10) return null;
      return { rate: done.filter(function (x) { return x.result === 'WIN'; }).length / done.length * 100, n: done.length };
    } catch (e) { return null; }
  }
  function renderPro() {
    var out = $p('proGrid'); if (!out) return;
    var cs = (typeof candles !== 'undefined' && candles && candles.length) ? candles : null;
    var s = proStats(cs), dec = 4;
    try { dec = (activeOtc >= 0 ? OTC_PAIRS[activeOtc].dec : PAIRS[active].dec) || 4; } catch (e) {}
    if (!s) { out.innerHTML = '<div class="pro-skel" aria-hidden="true"></div><div class="pro-note">ক্যান্ডেল ডেটা এলে Pro অ্যানালাইসিস দেখাবে — এই পেয়ারে সরাসরি ক্যান্ডেল না থাকলে সংখ্যা বানানো হয় না।</div>'; return; }
    var hw = histWinRate();
    var rows = [
      ['প্রাইস (শেষ ক্যান্ডেল)', num(s.last, dec)], ['EMA 9 / 21', num(s.e9, dec) + ' / ' + num(s.e21, dec)],
      ['EMA 50 / 200', num(s.e50, dec) + ' / ' + (s.e200 == null ? 'ডেটা কম' : num(s.e200, dec))],
      ['ট্রেন্ড (EMA স্ট্যাক)', s.trend], ['ট্রেন্ড শক্তি (ADX)', s.adx == null ? '—' : num(s.adx, 0) + (s.adx >= 25 ? ' শক্তিশালী' : s.adx < 20 ? ' দুর্বল/রেঞ্জ' : ' মাঝারি')],
      ['RSI', s.rsi == null ? '—' : num(s.rsi, 0)], ['MACD', s.macdBull == null ? '—' : s.macdBull ? 'বুলিশ ▲' : 'বিয়ারিশ ▼'],
      ['ভোলাটিলিটি (ATR %)', s.atrPct == null ? '—' : num(s.atrPct, 3) + '%'],
      ['সাপোর্ট / রেজিস্ট্যান্স (৫০)', num(s.support, dec) + ' / ' + num(s.resistance, dec)],
      ['অতীত উইন রেট (নিজের হিস্ট্রি)', hw ? num(hw.rate, 0) + '% (' + hw.n + 'টা) — সম্ভাবনা, গ্যারান্টি না' : 'ডেটা কম (১০+ রেজাল্ট লাগবে)']
    ];
    out.innerHTML = rows.map(function (r) { return '<div class="pro-cell"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; }).join('');
    var t = $p('proUpdated'); if (t) t.textContent = 'আপডেট: ' + new Date().toLocaleTimeString('bn-BD', { timeZone: 'Asia/Dhaka' }) + ' (ঢাকা)';
  }

  /* ---------- Pro backtest: win rate, P/L sim, max drawdown, RR ---------- */
  function proBacktestStats(cs, payoutPct) {
    if (!cs || cs.length < 40 || typeof analyze !== 'function') return null;
    var closes = cs.map(function (c) { return c.c; }), wins = 0, losses = 0, equity = 0, peak = 0, maxDD = 0, curve = [];
    for (var i = 30; i < closes.length - 1; i++) {
      var a = analyze(closes.slice(0, i + 1)); if (!a) continue;
      var win = (a.up && closes[i + 1] > closes[i]) || (!a.up && closes[i + 1] < closes[i]);
      if (win) { wins++; equity += payoutPct / 100; } else { losses++; equity -= 1; }
      peak = Math.max(peak, equity); maxDD = Math.max(maxDD, peak - equity); curve.push(+equity.toFixed(2));
    }
    var total = wins + losses; if (!total) return null;
    return { wins: wins, losses: losses, total: total, winRate: wins / total * 100, pnl: equity, maxDD: maxDD,
      rr: payoutPct / 100, breakeven: 100 / (1 + payoutPct / 100), curve: curve };
  }
  window.runProBacktest = function () {
    var out = $p('proBtOut'); if (!out) return;
    var payout = Math.min(100, Math.max(1, +($p('proPayout') || {}).value || 80));
    var s = proBacktestStats((typeof candles !== 'undefined') ? candles : null, payout);
    if (!s) { out.textContent = 'ব্যাকটেস্টের জন্য এই পেয়ারের ক্যান্ডেল ডেটা নেই — সংখ্যা বানানো হয়নি। BTC/ETH বা OTC (key থাকলে) পেয়ারে চালাও।'; return; }
    var label = ''; try { label = activeOtc >= 0 ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym; } catch (e) {}
    out.innerHTML = '<b>' + esc(label) + '</b> · মোট ' + s.total + ' ট্রেড · উইন রেট <b>' + num(s.winRate, 1) + '%</b> (' + s.wins + 'W/' + s.losses + 'L)' +
      '<br>সিমুলেশন P/L ($1/ট্রেড, ' + payout + '% payout): <b>' + (s.pnl >= 0 ? '+' : '') + num(s.pnl) + '$</b> · Max Drawdown: <b>-' + num(s.maxDD) + '$</b>' +
      '<br>Risk/Reward: 1 : ' + num(s.rr) + ' · লাভে থাকতে উইন রেট লাগবে ' + num(s.breakeven, 1) + '%+' +
      '<br><span class="pro-note">এটা অতীত ক্যান্ডেলের সিমুলেশন — আসল পারফরম্যান্স না, ভবিষ্যতের গ্যারান্টি না।</span>';
    try {
      var hist = JSON.parse(localStorage.getItem('tradepulse_pro_bt') || '[]');
      hist.unshift({ at: Date.now(), pair: label, total: s.total, winRate: +s.winRate.toFixed(1), pnl: +s.pnl.toFixed(2), maxDD: +s.maxDD.toFixed(2) });
      localStorage.setItem('tradepulse_pro_bt', JSON.stringify(hist.slice(0, 20)));
    } catch (e) {}
    window.__proBtLast = s;
  };
  window.exportProCSV = function () {
    var rows = [['time_dhaka', 'pair', 'total', 'win_rate_pct', 'pnl_usd_sim', 'max_drawdown_usd']];
    try { JSON.parse(localStorage.getItem('tradepulse_pro_bt') || '[]').forEach(function (h) {
      rows.push([new Date(h.at).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }), h.pair, h.total, h.winRate, h.pnl, h.maxDD]); }); } catch (e) {}
    if (typeof downloadCSV === 'function') downloadCSV('tradepulse-backtest.csv', rows);
  };

  /* ---------- Notifications (permission-based, user controlled) ---------- */
  function notifPref() { try { return localStorage.getItem('tradepulse_notif') === 'on'; } catch (e) { return false; } }
  window.toggleProNotif = function () {
    var btn = $p('proNotifBtn');
    if (!('Notification' in window)) { if (btn) btn.textContent = 'নোটিফিকেশন এই ব্রাউজারে নেই'; return; }
    if (notifPref()) { try { localStorage.setItem('tradepulse_notif', 'off'); } catch (e) {} syncNotifBtn(); return; }
    Notification.requestPermission().then(function (perm) {
      try { localStorage.setItem('tradepulse_notif', perm === 'granted' ? 'on' : 'off'); } catch (e) {}
      syncNotifBtn();
      if (perm === 'granted') new Notification('TradePulse', { body: 'সিগন্যাল নোটিফিকেশন চালু' });
    }).catch(function () {});
  };
  function syncNotifBtn() { var b = $p('proNotifBtn'); if (b) b.innerHTML = tpIcon(notifPref() ? 'bell' : 'bell-off') + (notifPref() ? ' নোটিফিকেশন অন' : ' নোটিফিকেশন অফ'); }
  var lastNotifSignal = '';
  function watchSignal() {
    var el = $p('v17Signal'); if (!el) return;
    var txt = (el.textContent || '').trim();
    if (!txt || txt === lastNotifSignal || /অপেক্ষা|খুঁজছি/.test(txt)) { lastNotifSignal = txt; return; }
    lastNotifSignal = txt;
    if (notifPref() && 'Notification' in window && Notification.permission === 'granted' && document.hidden) {
      try { new Notification('TradePulse সিগন্যাল', { body: txt }); } catch (e) {}
    }
  }

  /* ---------- Dashboard customization (persisted panel toggles) ---------- */
  window.toggleProPanel = function (key) {
    var map = { tm: '.tm-wrap', checklist: '.v16-wrap', pro: '#proPanel' };
    var el = document.querySelector(map[key] || ''); if (!el) return;
    var hidden = el.style.display === 'none';
    el.style.display = hidden ? '' : 'none';
    try { localStorage.setItem('tradepulse_hide_' + key, hidden ? '0' : '1'); } catch (e) {}
  };
  function applyPanelPrefs() {
    [['tm', '.tm-wrap'], ['checklist', '.v16-wrap']].forEach(function (pair) {
      try { if (localStorage.getItem('tradepulse_hide_' + pair[0]) === '1') { var el = document.querySelector(pair[1]); if (el) el.style.display = 'none'; } } catch (e) {}
    });
  }

  function init() { renderPro(); syncNotifBtn(); applyPanelPrefs(); setInterval(function () { renderPro(); watchSignal(); }, 15000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.__tpPro = { proStats: proStats, proBacktestStats: proBacktestStats, emaLast: emaLast };
})();
