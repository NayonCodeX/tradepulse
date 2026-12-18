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
  const level = risk >= 70 ? 'বেশি ঝুঁকি 🔴' : risk >= 45 ? 'মাঝারি ঝুঁকি 🟡' : 'কম ঝুঁকি 🟢';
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
  if (note) note.innerHTML = '⚠️ ' + r.advice + '<br><small>' + r.reasons.join(' · ') + '</small>';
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
    out.innerHTML = '<div class="note">❌ ব্যাকটেস্ট করা যায়নি — এই পেয়ারের ক্যান্ডেল ডেটা পাওয়া যায়নি (ফরেক্স/রেফারেন্স পেয়ারে keyless ক্যান্ডেল নেই; OTC-র জন্য OTCharts key লাগবে)। সংখ্যা বানানো হয়নি।</div>';
    return;
  }
  const s = backtestStats(data.cs, expiryCandles);
  const from = data.cs[0].t, to = data.cs[data.cs.length - 1].t;
  const fmtT = t => t ? new Date(t).toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const smallSample = s.total < 50 ? '<div class="note" style="margin-top:8px">⚠️ স্যাম্পল ছোট (' + s.total + 'টা সিগন্যাল) — এই হিসাব দিয়ে সিদ্ধান্ত নিও না।</div>' : '';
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
    if (note) note.textContent = '📊 Lightweight Charts লাইব্রেরি লোড হয়নি (ইন্টারনেট/CDN) — আগের canvas চার্ট দেখানো হচ্ছে।';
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
    if (note) note.textContent = '📊 Lightweight Charts (TradingView open-source) — নিজের লাইভ ক্যান্ডেল, EMA 9/21 আর সাপোর্ট/রেজিস্ট্যান্সসহ। সময় ঢাকা সময়।';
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
