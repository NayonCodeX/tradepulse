/* TradePulse v14 upgrade — backtest report, risk score, Lightweight Charts.
   Quotex binary only. No SL/TP, no accuracy claims, no fake data:
   every number below comes from real fetched candles or is shown as absent.
   Credit: Nayon Ahamed · GitHub https://github.com/NayonCodeX · Facebook https://facebook.com/NayonAhamedOfficial */
'use strict';

/* ---------- Risk score (0-100, higher = riskier) ---------- */
function computeRiskScore(cs, quality) {
  if (!cs || cs.length < 30) return null;
  const reasons = [];
  let risk = 30;
  const vol = (typeof volatility === 'function') ? volatility(cs) : null;
  if (vol) {
    if (vol.level === 'High') { risk += 22; reasons.push('ভোলাটিলিটি বেশি (+২২)'); }
    else if (vol.level === 'Low') { risk += 8; reasons.push('ভোলাটিলিটি কম — মুভমেন্ট ধীর (+৮)'); }
    else reasons.push('ভোলাটিলিটি স্বাভাবিক');
    if (vol.choppy) { risk += 20; reasons.push('মার্কেট choppy/রেঞ্জিং (+২০)'); }
  }
  const ad = (typeof adx === 'function') ? adx(cs) : null;
  if (ad && ad.adx != null) {
    if (ad.adx >= 30) { risk -= 10; reasons.push('ট্রেন্ড শক্তিশালী (−১০)'); }
    else if (ad.adx < 20) { risk += 12; reasons.push('ট্রেন্ড দুর্বল, ADX কম (+১২)'); }
  }
  if (quality != null && isFinite(quality)) {
    if (quality >= 80) { risk -= 12; reasons.push('কোয়ালিটি স্কোর ভালো (−১২)'); }
    else if (quality < 65) { risk += 18; reasons.push('কোয়ালিটি স্কোর থ্রেশহোল্ডের নিচে (+১৮)'); }
    else if (quality < 72) { risk += 8; reasons.push('কোয়ালিটি স্কোর মাঝারি (+৮)'); }
  }
  const nm = (typeof newsProximity === 'function') ? newsProximity() : null;
  if (nm != null && Math.abs(nm) <= 10) { risk += 20; reasons.push('বড় নিউজ কাছাকাছি (+২০)'); }
  risk = Math.max(0, Math.min(100, Math.round(risk)));
  const level = risk >= 70 ? 'বেশি ঝুঁকি ' : risk >= 45 ? 'মাঝারি ঝুঁকি ' : 'কম ঝুঁকি ';
  const advice = risk >= 70 ? 'এই ট্রেড বাদ দেওয়াই ভালো — অপেক্ষা করো।'
    : risk >= 45 ? 'ট্রেড করলে stake কম রাখো (ব্যালান্সের ১%-এর বেশি নয়)।'
    : 'ঝুঁকি তুলনামূলক কম — তবু গ্যারান্টি নেই, নিয়ম মেনে stake রাখো।';
  return { risk, level, advice, reasons };
}
function renderRisk() {
  const hero = document.getElementById('heroRisk');
  const ind = document.getElementById('indRisk');
  const note = document.getElementById('riskNote');
  if (!hero && !ind) return;
  let q = null;
  const hq = document.getElementById('heroQuality');
  if (hq) { const v = parseFloat(hq.textContent); if (isFinite(v)) q = v; }
  const cs = (typeof candles !== 'undefined') ? candles : [];
  const r = computeRiskScore(cs, q);
  if (!r) {
    if (hero) hero.textContent = 'ডেটা এলে হিসাব হবে';
    if (ind) ind.textContent = '—';
    return;
  }
  const col = r.risk >= 70 ? '#ff4565' : r.risk >= 45 ? '#ffb020' : '#00d68f';
  if (hero) { hero.textContent = r.risk + '/১০০ — ' + r.level; hero.style.color = col; }
  if (ind) { ind.textContent = r.risk + ' / ১০০ — ' + r.level; ind.style.color = col; }
  if (note) note.innerHTML = ''+tpIcon('warning')+' ' + r.advice + '<br><small>' + r.reasons.join(' · ') + '</small>';
}
setInterval(renderRisk, 5000);
setTimeout(renderRisk, 1500);

/* ---------- Backtest report (walk-forward on real candles) ---------- */
async function fetchBacktestCandles() {
  const isOtc = (typeof activeOtc !== 'undefined' && activeOtc >= 0);
  if (isOtc) {
    const cs = await fetchOtcCandlesFor(OTC_PAIRS[activeOtc].otc, tf);
    return { cs, label: OTC_PAIRS[activeOtc].label, source: 'OTCharts OTC লাইভ ক্যান্ডেল' };
  }
  const pair = PAIRS[active];
  if (pair.engine === 'binance') {
    const d = await binGet('/api/v3/klines?symbol=' + pair.bin + '&interval=' + BIN_TF[tf] + '&limit=500');
    if (Array.isArray(d) && d.length >= 40)
      return { cs: d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] })), label: pair.sym, source: 'Binance পাবলিক ক্যান্ডেল (রেফারেন্স — Quotex প্রাইস নয়)' };
  }
  return { cs: null, label: pair.sym, source: '' };
}
function backtestStats(cs, expiryCandles) {
  const closes = cs.map(c => c.c);
  let wins = 0, losses = 0, draws = 0, callW = 0, callL = 0, putW = 0, putL = 0;
  let streak = 0, maxLossStreak = 0;
  for (let i = 30; i + expiryCandles < closes.length; i++) {
    const a = analyze(closes.slice(0, i + 1));
    if (!a) continue;
    const entry = closes[i], exit = closes[i + expiryCandles];
    if (exit === entry) { draws++; continue; }
    const win = a.up ? exit > entry : exit < entry;
    if (win) { wins++; streak = 0; if (a.up) callW++; else putW++; }
    else { losses++; streak++; if (streak > maxLossStreak) maxLossStreak = streak; if (a.up) callL++; else putL++; }
  }
  const total = wins + losses;
  return { wins, losses, draws, total, callW, callL, putW, putL, maxLossStreak,
    winPct: total ? Math.round((wins / total) * 100) : null,
    // Hypothetical only, at the journal's assumed 80% payout, $1 per signal.
    hypoNet: +(wins * 0.8 - losses).toFixed(2) };
}
async function runBacktestReport() {
  const btn = document.getElementById('btReportBtn');
  const out = document.getElementById('btReportOut');
  const status = document.getElementById('btReportStatus');
  const expMin = parseInt(document.getElementById('btExp').value, 10) || 5;
  const tfMin = tf === '60' ? 60 : parseInt(tf, 10);
  const expiryCandles = Math.max(1, Math.round(expMin / tfMin));
  btn.disabled = true; status.textContent = 'ক্যান্ডেল ডেটা আনা হচ্ছে…';
  let data;
  try { data = await fetchBacktestCandles(); } catch (e) { data = { cs: null, label: '', source: '' }; }
  btn.disabled = false; status.textContent = '';
  if (!data.cs || data.cs.length < 40) {
    out.innerHTML = '<div class="note">'+tpIcon('x')+' ব্যাকটেস্ট করা যায়নি — এই পেয়ারের ক্যান্ডেল ডেটা পাওয়া যায়নি (ফরেক্স/রেফারেন্স পেয়ারে keyless ক্যান্ডেল নেই; OTC-র জন্য OTCharts key লাগবে)। সংখ্যা বানানো হয়নি।</div>';
    return;
  }
  const s = backtestStats(data.cs, expiryCandles);
  const from = data.cs[0].t, to = data.cs[data.cs.length - 1].t;
  const fmtT = t => t ? new Date(t).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const smallSample = s.total < 50 ? '<div class="note" style="margin-top:8px">স্যাম্পল ছোট (' + s.total + 'টা সিগন্যাল) — এই হিসাব দিয়ে সিদ্ধান্ত নিও না।</div>' : '';
  out.innerHTML =
    '<div style="font-size:17px;font-weight:800">' + data.label + ' · ' + (tf === '60' ? '1h' : tf + 'm') +
    ' ক্যান্ডেল · expiry ' + expMin + ' মিনিট — অতীতে <span class="' + (s.winPct >= 55 ? 'up' : 'down') + '">' + s.winPct + '%</span> সিগন্যাল ঠিক হতো</div>' +
    '<table class="clean" style="margin-top:10px"><tbody>' +
    '<tr><td>মোট সিগন্যাল</td><td><b>' + s.total + '</b> (' + s.wins + ' WIN / ' + s.losses + ' LOSS' + (s.draws ? ' / ' + s.draws + ' ড্র' : '') + ')</td></tr>' +
    '<tr><td>CALL ▲</td><td>' + s.callW + ' WIN / ' + s.callL + ' LOSS</td></tr>' +
    '<tr><td>PUT ▼</td><td>' + s.putW + ' WIN / ' + s.putL + ' LOSS</td></tr>' +
    '<tr><td>সবচেয়ে লম্বা হারার ধারা</td><td>' + s.maxLossStreak + 'টা পরপর LOSS</td></tr>' +
    '<tr><td>কাল্পনিক হিসাব ($১/সিগন্যাল, ৮০% পেআউট ধরে)</td><td><span class="' + (s.hypoNet >= 0 ? 'up' : 'down') + '">' + (s.hypoNet >= 0 ? '+' : '') + '$' + s.hypoNet + '</span> — শুধু ধারণার জন্য, আসল ট্রেডের ফল নয়</td></tr>' +
    '<tr><td>ডেটা</td><td>' + data.cs.length + 'টা ক্যান্ডেল · ' + fmtT(from) + ' → ' + fmtT(to) + ' (ঢাকা সময়) · উৎস: ' + data.source + '</td></tr>' +
    '</tbody></table>' + smallSample +
    '<div class="note" style="margin-top:8px">এটা শুধু অতীতের হিসাব — ভবিষ্যতে একই ফল হবে এমন কোনো গ্যারান্টি নেই। কোনো সিগন্যালই ১০০% না।</div>';
}

/* ---------- Lightweight Charts (TradingView open-source), canvas fallback ---------- */
let lwChartObj = null, lwSeries = null, lwEma9 = null, lwEma21 = null;
function drawLightweight() {
  const el = document.getElementById('lwChart');
  const note = document.getElementById('lwNote');
  const cv = document.getElementById('chart');
  if (!el || typeof candles === 'undefined' || !candles.length) return false;
  if (typeof LightweightCharts === 'undefined') {
    el.style.display = 'none';
    if (cv) cv.style.display = '';
    if (note) note.textContent = 'Lightweight Charts লাইব্রেরি লোড হয়নি (ইন্টারনেট/CDN) — আগের canvas চার্ট দেখানো হচ্ছে।';
    return false;
  }
  try {
    if (!lwChartObj) {
      lwChartObj = LightweightCharts.createChart(el, {
        width: el.clientWidth || 900, height: 320,
        layout: { background: { color: 'transparent' }, textColor: '#93a2c0' },
        grid: { vertLines: { color: 'rgba(140,170,255,.08)' }, horzLines: { color: 'rgba(140,170,255,.08)' } },
        timeScale: { timeVisible: true, secondsVisible: false },
        localization: { locale: 'bn-BD', timeFormatter: t => new Date(t * 1000).toLocaleTimeString('bn-BD', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' }) }
      });
      lwSeries = lwChartObj.addCandlestickSeries({ upColor: '#00d68f', downColor: '#ff4565', borderVisible: false, wickUpColor: '#00d68f', wickDownColor: '#ff4565' });
      lwEma9 = lwChartObj.addLineSeries({ color: '#38bdf8', lineWidth: 1, priceLineVisible: false });
      lwEma21 = lwChartObj.addLineSeries({ color: '#ffb020', lineWidth: 1, priceLineVisible: false });
      window.addEventListener('resize', () => { if (lwChartObj) lwChartObj.applyOptions({ width: el.clientWidth || 900 }); });
    }
    const seen = new Set(); const data = [];
    candles.forEach(c => {
      const t = Math.floor((c.t || Date.now()) / 1000);
      if (seen.has(t)) return; seen.add(t);
      data.push({ time: t, open: c.o, high: c.h, low: c.l, close: c.c });
    });
    data.sort((x, y) => x.time - y.time);
    lwSeries.setData(data);
    const closes = candles.map(c => c.c);
    const line = (arr) => data.map((d, i) => ({ time: d.time, value: arr[i] })).filter(d => isFinite(d.value));
    if (typeof emaArr === 'function') { lwEma9.setData(line(emaArr(closes, 9))); lwEma21.setData(line(emaArr(closes, 21))); }
    const sr = (typeof supportResistance === 'function') ? supportResistance(candles) : {};
    if (lwSeries._srLines) lwSeries._srLines.forEach(l => lwSeries.removePriceLine(l));
    lwSeries._srLines = [];
    if (sr.res != null) lwSeries._srLines.push(lwSeries.createPriceLine({ price: sr.res, color: '#ff4565', lineStyle: 2, title: 'R' }));
    if (sr.sup != null) lwSeries._srLines.push(lwSeries.createPriceLine({ price: sr.sup, color: '#00d68f', lineStyle: 2, title: 'S' }));
    lwChartObj.timeScale().fitContent();
    el.style.display = ''; if (cv) cv.style.display = 'none';
    if (note) note.textContent = 'Lightweight Charts (TradingView open-source) — নিজের লাইভ ক্যান্ডেল, EMA 9/21 আর সাপোর্ট/রেজিস্ট্যান্সসহ। সময় ঢাকা সময়।';
    return true;
  } catch (e) {
    el.style.display = 'none'; if (cv) cv.style.display = '';
    return false;
  }
}
if (typeof drawChart === 'function') {
  const origDrawChart = drawChart;
  drawChart = function () { if (!drawLightweight()) origDrawChart(); renderRisk(); };
}

/* ---------- v18 Time Machine: pre-trade simulation ----------
   Inspired by trader-skill "time machine" idea, Quotex version.
   Bootstrap simulation ONLY from own resolved signal history, or if that
   is too small, walk-forward outcomes on current real candles (backtest).
   No invented probability, no guarantee: simulation, not prediction. */
function tmBn(x) { return String(x).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]); }
function tmHistoryOutcomes(pair, dir, exp) {
  const h = (typeof loadHistory === 'function') ? loadHistory() : [];
  const resolved = h.filter(e => e.outcome === 'WIN' || e.outcome === 'LOSS');
  const tiers = [
    { f: e => e.pair === pair && (!dir || e.dir === dir) && (e.exp || 5) === exp, label: pair + (dir ? ' ' + dir : '') + ' · expiry ' + exp + ' মি — নিজের সিগন্যাল হিস্ট্রি' },
    { f: e => e.pair === pair && (!dir || e.dir === dir), label: pair + (dir ? ' ' + dir : '') + ' — নিজের সিগন্যাল হিস্ট্রি' },
    { f: e => !dir || e.dir === dir, label: (dir ? dir + ' ' : '') + 'সব পেয়ার — নিজের সিগন্যাল হিস্ট্রি' },
    { f: () => true, label: 'সব সিগন্যাল — নিজের হিস্ট্রি' }
  ];
  for (const t of tiers) {
    const arr = resolved.filter(t.f).map(e => e.outcome === 'WIN' ? 1 : 0);
    if (arr.length >= 20) return { outcomes: arr, source: t.label };
  }
  return null;
}
function tmBacktestOutcomes(pair, dir, exp) {
  const cs = (typeof candles !== 'undefined' && Array.isArray(candles)) ? candles : [];
  if (cs.length < 40 || typeof analyze !== 'function') return null;
  const tfMin = (typeof tf !== 'undefined' && tf === '60') ? 60 : parseInt(typeof tf !== 'undefined' ? tf : '1', 10) || 1;
  const step = Math.max(1, Math.round(exp / tfMin));
  const closes = cs.map(c => c.c);
  const arr = [];
  for (let i = 30; i + step < closes.length; i++) {
    const a = analyze(closes.slice(0, i + 1));
    if (!a) continue;
    const d = a.up ? 'CALL' : 'PUT';
    if (dir && d !== dir) continue;
    if (closes[i + step] === closes[i]) continue;
    arr.push((a.up ? closes[i + step] > closes[i] : closes[i + step] < closes[i]) ? 1 : 0);
  }
  if (arr.length < 20) return null;
  return { outcomes: arr, source: pair + (dir ? ' ' + dir : '') + ' · expiry ' + exp + ' মি — আগের ক্যান্ডেল ব্যাকটেস্ট (' + cs.length + ' ক্যান্ডেল)' };
}
function tmSimulate(outcomes, trades, stake, payoutPct, runs, rng) {
  runs = runs || 1000; rng = rng || Math.random;
  const n = outcomes.length;
  const wins = outcomes.reduce((s, v) => s + v, 0);
  const p = wins / n;
  const winAmt = stake * payoutPct / 100;
  const finals = [];
  let profitRuns = 0, streakRuns = 0;
  for (let r = 0; r < runs; r++) {
    let bal = 0, streak = 0, hadStreak = false;
    for (let i = 0; i < trades; i++) {
      const win = outcomes[Math.floor(rng() * n)] === 1;
      bal += win ? winAmt : -stake;
      streak = win ? 0 : streak + 1;
      if (streak >= 3) hadStreak = true;
    }
    finals.push(+bal.toFixed(2));
    if (bal > 0) profitRuns++;
    if (hadStreak) streakRuns++;
  }
  finals.sort((a, b) => a - b);
  const pct = q => finals[Math.min(runs - 1, Math.max(0, Math.floor(q * runs)))];
  return {
    sample: n, wins, winPct: Math.round(p * 100),
    evPerTrade: +(p * winAmt - (1 - p) * stake).toFixed(2),
    breakevenPct: Math.round(100 / (1 + payoutPct / 100)),
    profitProb: Math.round(profitRuns / runs * 100),
    streakProb: Math.round(streakRuns / runs * 100),
    median: pct(0.5), p10: pct(0.1), p90: pct(0.9),
    worst: finals[0], best: finals[runs - 1], runs
  };
}
function runTimeMachine() {
  const out = document.getElementById('tmOut');
  if (!out) return;
  const pairEl = document.getElementById('heroPair');
  const pair = pairEl ? pairEl.textContent.trim() : '';
  let dir = document.getElementById('tmDir').value;
  if (dir === 'auto') {
    const hb = document.getElementById('heroBig');
    dir = hb && hb.classList.contains('call') ? 'CALL' : hb && hb.classList.contains('put') ? 'PUT' : '';
  }
  const exp = parseInt(document.getElementById('tmExp').value, 10) || 5;
  const stake = Math.max(1, parseFloat(document.getElementById('tmStake').value) || 1);
  const payout = Math.min(100, Math.max(1, parseFloat(document.getElementById('tmPayout').value) || 80));
  const trades = parseInt(document.getElementById('tmTrades').value, 10) || 20;
  const data = tmHistoryOutcomes(pair, dir, exp) || tmBacktestOutcomes(pair, dir, exp);
  if (!data) {
    out.innerHTML = ''+tpIcon('pause')+' <b>ডেটা কম — সিমুলেশন করা যাবে না।</b> কমপক্ষে ২০টা যাচাই করা সিগন্যাল বা যথেষ্ট লাইভ ক্যান্ডেল লাগবে। সংখ্যা বানানো হয়নি।';
    return;
  }
  const s = tmSimulate(data.outcomes, trades, stake, payout, 1000);
  const money = v => (v >= 0 ? '+$' : '−$') + tmBn(Math.abs(v).toFixed(2));
  const cls = v => v >= 0 ? 'up' : 'down';
  const small = s.sample < 50 ? ' স্যাম্পল ছোট — সাবধানে নাও।' : '';
  out.innerHTML =
    '<b>' + pair + (dir ? ' · ' + (dir === 'CALL' ? '▲ CALL' : '▼ PUT') : ' · সব দিক') + ' · expiry ' + tmBn(exp) + ' মি</b> — ' +
    tmBn(s.runs) + ' বার সিমুলেশন, প্রতি বার ' + tmBn(trades) + ' ট্রেড ($' + tmBn(stake) + ', payout ' + tmBn(payout) + '%)' +
    '<div class="tm-grid">' +
    '<div class="tm-cell"><div class="v ' + (s.profitProb >= 50 ? 'up' : 'down') + '">' + tmBn(s.profitProb) + '%</div><div class="k">লাভে শেষ হওয়ার সম্ভাবনা</div></div>' +
    '<div class="tm-cell"><div class="v ' + cls(s.median) + '">' + money(s.median) + '</div><div class="k">মাঝামাঝি ফল (median)</div></div>' +
    '<div class="tm-cell"><div class="v">' + money(s.p10) + ' … ' + money(s.p90) + '</div><div class="k">সাধারণ সীমা (১০–৯০%)</div></div>' +
    '<div class="tm-cell"><div class="v ' + cls(s.evPerTrade) + '">' + money(s.evPerTrade) + '</div><div class="k">প্রতি ট্রেডে গড় প্রত্যাশা</div></div>' +
    '<div class="tm-cell"><div class="v">' + tmBn(s.winPct) + '%</div><div class="k">আগের ডেটায় উইন রেট (' + tmBn(s.wins) + '/' + tmBn(s.sample) + ')</div></div>' +
    '<div class="tm-cell"><div class="v">' + tmBn(s.breakevenPct) + '%</div><div class="k">লাভে থাকতে ন্যূনতম উইন রেট</div></div>' +
    '<div class="tm-cell"><div class="v down">' + tmBn(s.streakProb) + '%</div><div class="k">পরপর ৩+ হার আসার সম্ভাবনা</div></div>' +
    '<div class="tm-cell"><div class="v">' + money(s.worst) + ' … ' + money(s.best) + '</div><div class="k">সবচেয়ে খারাপ … সেরা ফল</div></div>' +
    '</div>' +
    '<div class="tm-verdict">' + (s.evPerTrade > 0
      ? 'আগের ডেটা অনুযায়ী প্রত্যাশা পজিটিভ — তবু ছোট stake, গ্যারান্টি না।'
      : 'আগের ডেটা অনুযায়ী প্রত্যাশা নেগেটিভ — এই ট্রেড বাদ / অপেক্ষা করাই ভালো।') + '</div>' +
    '<div style="margin-top:8px;color:var(--muted);font-size:12.5px">ডেটা: ' + data.source + '। এটা সিমুলেশন, ভবিষ্যদ্বাণী না — আসল ফল আলাদা হতে পারে।' + small + '</div>';
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign(module.exports || {}, { tmSimulate, tmHistoryOutcomes, tmBacktestOutcomes });
}
