/* TradePulse app part 2 — loaded right after app.js, same global scope. */
/* ================= Canvas chart (OTC pairs) ================= */
function drawChart() {
  const cv = $('chart');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  if (!candles.length) return;
  const all = candles.flatMap(c => [c.h, c.l]);
  const hi = Math.max(...all), lo = Math.min(...all), pad = (hi - lo) * 0.12 || 1;
  const y = v => H - ((v - (lo - pad)) / ((hi - lo) + pad * 2)) * H;
  const bw = W / candles.length;
  candles.forEach((c, i) => {
    const x = i * bw + bw / 2, up = c.c >= c.o, col = up ? '#00d68f' : '#ff4565';
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y(c.h)); ctx.lineTo(x, y(c.l)); ctx.stroke();
    const top = y(Math.max(c.o, c.c)), bot = y(Math.min(c.o, c.c));
    ctx.fillRect(x - bw * 0.32, top, bw * 0.64, Math.max(2, bot - top));
  });
  const closes = candles.map(c => c.c);
  [[9, '#38bdf8'], [21, '#ffb020']].forEach(([n, col]) => {
    ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath();
    emaArr(closes, n).forEach((v, i) => { const x = i * bw + bw / 2; i ? ctx.lineTo(x, y(v)) : ctx.moveTo(x, y(v)); });
    ctx.stroke();
  });
  // Support / Resistance levels (dashed lines)
  const sr = supportResistance(candles);
  ctx.setLineDash([6, 4]); ctx.lineWidth = 1.2; ctx.font = '12px sans-serif';
  if (sr.res != null) {
    ctx.strokeStyle = 'rgba(255,69,101,.65)'; ctx.fillStyle = '#ff4565';
    ctx.beginPath(); ctx.moveTo(0, y(sr.res)); ctx.lineTo(W, y(sr.res)); ctx.stroke();
    ctx.fillText('R ' + sr.res.toFixed(2), 6, y(sr.res) - 4);
  }
  if (sr.sup != null) {
    ctx.strokeStyle = 'rgba(0,214,143,.65)'; ctx.fillStyle = '#00d68f';
    ctx.beginPath(); ctx.moveTo(0, y(sr.sup)); ctx.lineTo(W, y(sr.sup)); ctx.stroke();
    ctx.fillText('S ' + sr.sup.toFixed(2), 6, y(sr.sup) - 4);
  }
  ctx.setLineDash([]);
  const last = closes[closes.length - 1];
  ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath(); ctx.moveTo(0, y(last)); ctx.lineTo(W, y(last)); ctx.stroke(); ctx.setLineDash([]);
}

/* ================= Multi-timeframe confluence ================= */
async function fetchCandlesFor(pair, tfKey) {
  if (pair.engine === 'binance') {
    const d = await binGet('/api/v3/klines?symbol=' + pair.bin + '&interval=' + BIN_TF[tfKey] + '&limit=100');
    if (Array.isArray(d) && d.length >= 30) return d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
    return null;
  }
  return null;
}
async function fetchOtcCandlesFor(otcSym, tfKey) {
  if (!otcKey) return null;
  try {
    const r = await fetch('https://otcharts.com/v1/candles?venue=quotex&symbol=' + otcSym + '&tf=' + OTC_TF[tfKey] + '&limit=100', { headers: { 'Authorization': 'Bearer ' + otcKey } });
    if (!r.ok) return null;
    const d = await r.json();
    if (d.candles && d.candles.length >= 30) return d.candles.map(c => ({ o: c.open, h: c.high, l: c.low, c: c.close, t: c.time * 1000 }));
    return null;
  } catch (e) { return null; }
}
async function computeConfluence() {
  const rowsEl = $('confRows'), verdictEl = $('confVerdict');
  const isOtc = activeOtc >= 0;
  const label = isOtc ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  const isEngine = isOtc || PAIRS[active].engine === 'binance';
  if (!isEngine) {
    verdictEl.className = 'conf-verdict wait';
    verdictEl.textContent = 'এই পেয়ারের কনফ্লুয়েন্স TradingView অ্যানালাইসিসে দেখো (নিচে)';
    rowsEl.innerHTML = ['1', '5', '15', '60'].map(k =>
      `<div class="conf-row"><span class="tf">${k === '60' ? '1h' : k + 'm'}</span><span class="dir">—</span><span class="bar"><i style="width:0%"></i></span><span class="cf">—</span></div>`).join('');
    return;
  }
  verdictEl.className = 'conf-verdict wait';
  verdictEl.textContent = 'কনফ্লুয়েন্স হিসাব হচ্ছে…';
  const tfs = ['1', '5', '15', '60'];
  const results = [];
  for (const k of tfs) {
    let cs = null;
    if (isOtc) cs = await fetchOtcCandlesFor(OTC_PAIRS[activeOtc].otc, k);
    else cs = await fetchCandlesFor(PAIRS[active], k);
    if (cs && cs.length >= 30) {
      const a = analyze(cs.map(x => x.c));
      if (a) results.push({ tf: k, up: a.up, conf: a.conf, score: a.score });
    } else {
      results.push({ tf: k, up: null, conf: null, score: 0 });
    }
  }
  confCache = { label, results, at: Date.now() };
  const done = results.filter(r => r.up !== null);
  rowsEl.innerHTML = results.map(r => {
    const name = r.tf === '60' ? '1h' : r.tf + 'm';
    if (r.up === null) return `<div class="conf-row"><span class="tf">${name}</span><span class="dir">—</span><span class="bar"><i style="width:0%"></i></span><span class="cf">—</span></div>`;
    const col = r.up ? '#00d68f' : '#ff4565';
    return `<div class="conf-row"><span class="tf">${name}</span><span class="dir ${r.up ? 'up' : 'down'}">${r.up ? '▲ CALL' : '▼ PUT'}</span><span class="bar"><i style="width:${r.conf}%;background:${col}"></i></span><span class="cf">${r.conf}%</span></div>`;
  }).join('');
  if (done.length === 0) {
    verdictEl.className = 'conf-verdict wait';
    verdictEl.textContent = 'ক্যান্ডেল ডেটা আসেনি — ইন্টারনেট চেক করো';
    return;
  }
  let wSum = 0, wTot = 0, agree = 0;
  const firstUp = done[0].up;
  done.forEach(r => { wSum += CONF_W[r.tf] * r.score; wTot += CONF_W[r.tf]; if (r.up === firstUp) agree++; });
  const avgScore = wSum / wTot;
  const allAgree = agree === done.length;
  const majority = agree >= 3;
  if (allAgree && done.length === 4) {
    verdictEl.className = 'conf-verdict ' + (firstUp ? 'strong-buy' : 'strong-put');
    verdictEl.textContent = (firstUp ? 'STRONG CALL' : 'STRONG PUT') + ' — 4/4 টাইমফ্রেম একমত';
  } else if (majority) {
    verdictEl.className = 'conf-verdict ' + (firstUp ? 'strong-buy' : 'strong-put');
    verdictEl.textContent = (firstUp ? 'CALL' : 'PUT') + ' — ' + agree + '/' + done.length + ' টাইমফ্রেম একমত';
  } else {
    verdictEl.className = 'conf-verdict mixed';
    verdictEl.textContent = 'MIXED — টাইমফ্রেমগুলো একমত না, সাবধানে ট্রেড করো';
  }
}

/* ================= Signal history + accuracy ================= */
function loadHistory() { return lsGet('tradepulse_sig_history', []); }
function saveHistory(h) { lsSet('tradepulse_sig_history', h.slice(0, 200)); }
function logSignal(pair, dir, conf, price, tfKey) {
  if (price == null || isNaN(price)) return;
  const now = Date.now();
  const last = lastLogAt[pair];
  if (last && last.dir === dir && now - last.t < 4 * 60 * 1000) return;
  lastLogAt[pair] = { dir, t: now };
  const h = loadHistory();
  h.unshift({ t: now, pair, dir, conf, price, tf: tfKey || tf, exp: suggestExpiry(), outcome: null });
  saveHistory(h);
  renderHistory();
}
function currentPriceFor(pairLabel) {
  const o = OTC_PAIRS.find(x => x.label === pairLabel);
  if (o) return otcPrices[o.otc];
  const p = PAIRS.find(x => x.sym === pairLabel);
  return p ? p.price : null;
}
function resolveOutcomes() {
  // A signal is judged at its own expiry. If the price at that moment was
  // missed (page closed / no data), it is marked UNVERIFIED - never guessed.
  const h = loadHistory();
  let changed = false;
  const now = Date.now();
  h.forEach(e => {
    if (e.outcome) return;
    const due = e.t + (e.exp || 5) * 60 * 1000;
    if (now < due) return;
    if (now > due + 10 * 60 * 1000) { e.outcome = 'UNVERIFIED'; changed = true; return; }
    const cur = currentPriceFor(e.pair);
    if (cur == null || isNaN(cur)) return; // still inside the window - retry next tick
    e.outcome = (e.dir === 'CALL' && cur > e.price) || (e.dir === 'PUT' && cur < e.price) ? 'WIN' : 'LOSS';
    changed = true;
  });
  if (changed) { saveHistory(h); renderHistory(); }
}
function dhakaHourOf(ts) {
  return (+new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', hour12: false }).format(new Date(ts))) % 24;
}
function accuracyReport(h) {
  const resolved = h.filter(e => e.outcome === 'WIN' || e.outcome === 'LOSS');
  const wins = resolved.filter(e => e.outcome === 'WIN').length;
  const bucket = keyFn => {
    const m = {};
    resolved.forEach(e => {
      const k = keyFn(e);
      const b = m[k] || (m[k] = { key: k, w: 0, l: 0 });
      if (e.outcome === 'WIN') b.w++; else b.l++;
    });
    return Object.values(m).map(b => ({ ...b, tot: b.w + b.l, pct: Math.round((b.w / (b.w + b.l)) * 100) }))
      .sort((a, b) => b.pct - a.pct || b.tot - a.tot);
  };
  const byPair = bucket(e => e.pair);
  const byHour = bucket(e => dhakaHourOf(e.t));
  const byExpiry = bucket(e => e.exp || 5).sort((a, b) => a.key - b.key);
  const bestPair = byPair.find(b => b.tot >= 3) || null;
  const bestHour = byHour.find(b => b.tot >= 3) || null;
  return {
    total: h.length, resolved: resolved.length, wins,
    losses: resolved.length - wins,
    unverified: h.filter(e => e.outcome === 'UNVERIFIED').length,
    pending: h.filter(e => !e.outcome).length,
    winRate: resolved.length ? Math.round((wins / resolved.length) * 100) : null,
    byPair, byHour, byExpiry, bestPair, bestHour
  };
}
function renderAccuracy() {
  const el = $('accReport');
  if (!el) return;
  const r = accuracyReport(loadHistory());
  if (!r.resolved) {
    el.innerHTML = '<div class="note" style="margin-top:10px">'+tpIcon('chart')+' <b>Accuracy রিপোর্ট:</b> এখনো যাচাই করা সিগন্যাল নেই — সিগন্যাল এলে expiry শেষে নিজে নিজে যাচাই হয়ে এখানে রিপোর্ট জমবে।</div>';
    return;
  }
  const bnH = h => String(h).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  const expLine = r.byExpiry.map(b => `${bnH(b.key)} মিনিট: ${bnH(b.pct)}% (${bnH(b.w)}/${bnH(b.tot)})`).join(' · ');
  el.innerHTML = `<div class="acc-grid">
    <div class="acc-cell"><div class="v ${r.winRate >= 55 ? 'up' : r.winRate < 45 ? 'down' : ''}">${bnH(r.winRate)}%</div><div class="k">সব মিলিয়ে উইন রেট<br>${bnH(r.wins)} WIN / ${bnH(r.losses)} LOSS</div></div>
    <div class="acc-cell"><div class="v" style="font-size:20px">${r.bestPair ? r.bestPair.key : '—'}</div><div class="k">সেরা পেয়ার${r.bestPair ? `<br>${bnH(r.bestPair.pct)}% (${bnH(r.bestPair.w)}/${bnH(r.bestPair.tot)})` : '<br>কমপক্ষে ৩টা যাচাই লাগবে'}</div></div>
    <div class="acc-cell"><div class="v" style="font-size:20px">${r.bestHour ? bnH(r.bestHour.key) + ':০০' : '—'}</div><div class="k">সেরা সময় (ঢাকা)${r.bestHour ? `<br>${bnH(r.bestHour.pct)}% (${bnH(r.bestHour.w)}/${bnH(r.bestHour.tot)})` : '<br>কমপক্ষে ৩টা যাচাই লাগবে'}</div></div>
    <div class="acc-cell"><div class="v" style="font-size:20px">${bnH(r.unverified)}</div><div class="k">যাচাই হয়নি<br>ওই সময়ে প্রাইস পাওয়া যায়নি</div></div>
  </div>
  <div class="note" style="margin-top:8px">Expiry অনুযায়ী: ${expLine} — অতীতের হিসাব, ভবিষ্যতের গ্যারান্টি না।</div>`;
}
function renderHistory() {
  const h = loadHistory();
  const resolved = h.filter(e => e.outcome);
  const wins = resolved.filter(e => e.outcome === 'WIN').length;
  const wr = $('winRate');
  if (!resolved.length) wr.textContent = 'এখনো যাচাই করা সিগন্যাল নেই — ৫ মিনিট পর ফলাফল আসবে';
  else wr.textContent = `উইন রেট: ${Math.round((wins / resolved.length) * 100)}%  (${wins} WIN / ${resolved.length - wins} LOSS — মোট ${resolved.length}টি যাচাই করা সিগন্যাল)`;
  renderPairWinRate(resolved);
  renderAccuracy();
  const el = $('histList');
  if (!h.length) { el.innerHTML = '<div class="note">এখনো কোনো সিগন্যাল লগ হয়নি।</div>'; return; }
  el.innerHTML = h.map(e => {
    const badge = e.outcome === 'WIN' ? '<span class="win-badge win">WIN '+tpIcon('check')+'</span>' :
      e.outcome === 'LOSS' ? '<span class="win-badge loss">LOSS '+tpIcon('x')+'</span>' :
      e.outcome === 'UNVERIFIED' ? '<span class="win-badge pend">যাচাই হয়নি</span>' : '<span class="win-badge pend">অপেক্ষা…</span>';
    return `<div class="hist-row"><span class="t">${dhakaDateTime(e.t)}</span><b>${e.pair}</b>
      <span class="${e.dir === 'CALL' ? 'up' : 'down'}" style="font-weight:800">${e.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</span>
      <span>${e.conf}%</span><span style="color:#93a2c0">expiry ${e.exp || 5} মি · @ ${e.price}</span><span style="margin-left:auto">${badge}</span></div>`;
  }).join('');
}
function renderPairWinRate(resolved) {
  const el = $('pairWinRate');
  if (!el) return;
  if (!resolved.length) { el.innerHTML = ''; return; }
  const byPair = {}, byTf = {};
  resolved.forEach(e => {
    const p = byPair[e.pair] || (byPair[e.pair] = { w: 0, l: 0 });
    if (e.outcome === 'WIN') p.w++; else p.l++;
    const k = e.tf ? (e.tf === '60' ? '১ঘণ্টা' : e.tf + 'মি') : 'আগের';
    const t = byTf[k] || (byTf[k] = { w: 0, l: 0 });
    if (e.outcome === 'WIN') t.w++; else t.l++;
  });
  const rows = Object.keys(byPair).map(k => {
    const p = byPair[k], tot = p.w + p.l;
    return { pair: k, w: p.w, l: p.l, pct: Math.round((p.w / tot) * 100), tot };
  }).sort((a, b) => b.pct - a.pct || b.tot - a.tot);
  const tfLine = Object.keys(byTf).map(k => {
    const t = byTf[k], tot = t.w + t.l;
    return `${k}: ${Math.round((t.w / tot) * 100)}% (${t.w}/${tot})`;
  }).join(' · ');
  el.innerHTML = `<div style="font-size:12px;letter-spacing:1.5px;color:#93a2c0;text-transform:uppercase;margin-bottom:6px">প্রতি পেয়ারের উইন রেট — কোন পেয়ারে আগে কত জিতেছে</div>
    <table class="clean"><thead><tr><th>পেয়ার</th><th>WIN</th><th>LOSS</th><th>উইন রেট</th></tr></thead><tbody>${rows.map(r =>
      `<tr><td><b>${r.pair}</b></td><td class="up" style="font-weight:800">${r.w}</td><td class="down" style="font-weight:800">${r.l}</td><td style="font-weight:800" class="${r.pct >= 55 ? 'up' : r.pct < 45 ? 'down' : ''}">${r.pct}%</td></tr>`).join('')}</tbody></table>
    <div class="note" style="margin-top:6px">টাইমফ্রেম অনুযায়ী: ${tfLine} — এটা অতীতের হিসাব, ভবিষ্যতের গ্যারান্টি না।</div>`;
}
function clearHistory() { saveHistory([]); lastLogAt = {}; renderHistory(); }
function downloadCSV(filename, rows) {
  const csv = rows.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportHistoryCSV() {
  const h = loadHistory();
  if (!h.length) { alert('হিস্ট্রি খালি — আগে সিগন্যাল আসতে দাও।'); return; }
  downloadCSV('tradepulse-signal-history.csv', [['Time (Dhaka)', 'Pair', 'Direction', 'Quality %', 'Expiry (min)', 'Price at signal', 'Timeframe', 'Outcome'],
    ...h.map(e => [new Date(e.t).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }), e.pair, e.dir, e.conf, e.exp || 5, e.price, e.tf || '', e.outcome || 'PENDING'])]);
}

/* ================= Strong-signal alert (sound + flash) ================= */
function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { /* no audio support */ }
}
function beep() {
  if (!soundOn) return;
  try {
    ensureAudio();
    if (!audioCtx) return;
    [880, 1174].forEach((f, i) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = f; o.type = 'sine';
      const t0 = audioCtx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.15, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + 0.16);
    });
  } catch (e) { /* ignore */ }
}
function maybeAlert(label, dir, conf) {
  if (conf < 80) return;
  const now = Date.now();
  if (lastStrongAlert && lastStrongAlert.pair === label && lastStrongAlert.dir === dir && now - lastStrongAlert.t < 10 * 60 * 1000) return;
  lastStrongAlert = { pair: label, dir, t: now };
  beep();
  const box = $('signalBox');
  box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
  // কোন মার্কেট ভালো — নাম + OTC/Real Market ট্যাগসহ ঘোষণা
  const selType = activeOtc >= 0 ? 'OTC' : 'Real Market';
  const ann = renderBestMarket({ pair: label, dir, exp: suggestExpiry(), q: conf, type: selType }, false);
  const m = ann.market || { pair: label, dir, exp: suggestExpiry(), q: conf, type: selType };
  $('alertText').textContent = `STRONG ${m.dir} — ভালো মার্কেট: ${marketDisplayName(m)} (${m.q}% স্কোর) · এক্সপায়ারি ${m.exp} মিনিট`;
  $('alertBanner').classList.add('show');
  speakSignal(m.pair, m.dir, m.exp, m.type);
}
function hideAlert() { $('alertBanner').classList.remove('show'); }
function toggleSound() {
  soundOn = !soundOn;
  try { localStorage.setItem('tradepulse_sound', soundOn ? 'on' : 'off'); } catch (e) {}
  $('soundBtn').textContent = soundOn ? 'সাউন্ড অন' : 'সাউন্ড অফ';
  if (soundOn) beep();
}
document.addEventListener('click', ensureAudio, { once: true });

/* ================= 1-minute early alert + quality threshold ================= */
function candlePeriodMs() { return { '1': 60000, '5': 300000, '15': 900000, '60': 3600000 }[tf] || 60000; }
function setThreshold(v) {
  qualityThreshold = +v || 65;
  try { localStorage.setItem('tradepulse_min_score', String(qualityThreshold)); } catch (e) {}
  const el = $('scoreThresholdVal'); if (el) el.textContent = qualityThreshold;
  const s = $('scoreThreshold'); if (s && +s.value !== qualityThreshold) s.value = qualityThreshold;
}
function toggleEarlyAlert() {
  earlyAlertOn = !earlyAlertOn;
  try { localStorage.setItem('tradepulse_early_alert', earlyAlertOn ? 'on' : 'off'); } catch (e) {}
  const b = $('earlyAlertBtn'); if (b) b.textContent = earlyAlertOn ? 'আগাম অ্যালার্ট: চালু' : 'আগাম অ্যালার্ট: বন্ধ';
  const hn = $('heroNote');
  if (hn) hn.textContent = earlyAlertOn ? 'ক্যান্ডেল শেষের ১৫ সেকেন্ড আগে আগাম সিগন্যাল আসবে — সাউন্ডসহ।' : 'আগাম অ্যালার্ট বন্ধ আছে — চালু করলে ক্যান্ডেল শেষের ১৫ সেকেন্ড আগে সিগন্যাল আসবে।';
}
function tickEarly() {
  // Countdown to next candle close (next evaluation)
  const period = candlePeriodMs();
  const now = Date.now();
  const remainMs = period - (now % period);
  const s = Math.floor(remainMs / 1000);
  const cd = $('heroCountdown');
  if (cd) cd.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  const tfNote = $('heroTfNote');
  if (tfNote) tfNote.textContent = (tf === '60' ? '১ ঘণ্টা' : tf + ' মিনিট') + 'র ক্যান্ডেল';
  if (oneMinMode) renderOneMinStatus(); // live 1m candle-close countdown
  if (!earlyAlertOn) return;
  if (!candles.length || candles.length < 30) return;
  if (activeOtc < 0 && PAIRS[active].engine !== 'binance') return; // no candle data on reference pairs
  if (remainMs > 15000 || remainMs <= 0) return; // fire only in the last 15 seconds
  const key = tf + '|' + Math.floor(now / period);
  if (earlyFiredFor === key) return;
  earlyFiredFor = key;
  const closes = candles.map(x => x.c);
  const a = analyze(closes);
  if (!a) return;
  const dir = a.up ? 'CALL' : 'PUT';
  const pat = detectPattern(candles), sr = supportResistance(candles), ad = adx(candles), div = detectDivergence(candles);
  const proxy = analyzeProxyFilters(candles, dir);
  if (proxy.breakoutBlock) return; // never alert on an unconfirmed/failed breakout
  const { q } = computeQuality(candles, dir, a, { pat, sr, ad, div, tfAgree: null, newsMin: newsProximity(), proxy });
  if (q < qualityThreshold) return; // never alert a weak signal
  const regime = classifyRegime(candles, a);
  if (regime.choppy) return; // choppy market — hold the alert
  const label = activeOtc >= 0 ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  if (oneMinMode) {
    // ১ মিনিট মোড: early + voice alert only when the stricter gate passes
    const gate = oneMinGate({
      on: true, hasData: true, q, threshold: qualityThreshold, dir,
      verdict1m: verdict1mFor(label, candles),
      choppy: regime.choppy, breakoutBlock: proxy.breakoutBlock, newsMin: newsProximity()
    });
    if (!gate.pass) return;
  }
  const exp = suggestExpiry();
  beep();
  const box = $('signalBox');
  box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
  // কোন মার্কেট ভালো — নাম + OTC/Real Market ট্যাগসহ ঘোষণা
  const selType = activeOtc >= 0 ? 'OTC' : 'Real Market';
  const ann = renderBestMarket({ pair: label, dir, exp, q, type: selType }, false);
  const m = ann.market || { pair: label, dir, exp, q, type: selType };
  $('alertText').textContent = `আগাম সিগন্যাল — ভালো মার্কেট: ${marketDisplayName(m)}: ${m.dir} (${m.q}% স্কোর) · এক্সপায়ারি ${m.exp} মিনিট — পরের ক্যান্ডেলে ট্রেড`;
  $('alertBanner').classList.add('show');
  speakSignal(m.pair, m.dir, m.exp, m.type);
  const hn = $('heroNote');
  if (hn) hn.textContent = `আগাম সিগন্যাল: ভালো মার্কেট ${marketDisplayName(m)} ${m.dir} — ${m.q}% স্কোর, এক্সপায়ারি ${m.exp} মিনিট। পরের ক্যান্ডেল শুরু হতেই ট্রেড।`;
}

/* ================= Best-pair ranking (live, OTC) ================= */
async function renderRanking(manual) {
  const body = $('rankBody'), upd = $('rankUpd'), btn = $('rankBtn');
  if (!body) return;
  if (!otcKey) {
    body.innerHTML = '<tr><td colspan="5" style="color:#93a2c0">OTC key বসালে এখানে সেরা পেয়ারের র‍্যাঙ্কিং আসবে — উপরের OTC সেটিংসে key বসাও।</td></tr>';
    if (upd) upd.textContent = '';
    return;
  }
  if (btn) btn.disabled = true;
  const rows = [];
  for (const o of OTC_PAIRS) {
    const cs = await fetchOtcCandlesFor(o.otc, '5');
    if (!cs || cs.length < 30) continue;
    const a = analyze(cs.map(x => x.c));
    if (!a) continue;
    const dir = a.up ? 'CALL' : 'PUT';
    const proxy = analyzeProxyFilters(cs, dir);
    let { q } = computeQuality(cs, dir, a, { pat: detectPattern(cs), sr: supportResistance(cs), ad: adx(cs), div: detectDivergence(cs), tfAgree: null, newsMin: newsProximity(), proxy });
    if (proxy.breakoutBlock) q = Math.min(q, qualityThreshold - 1); // unconfirmed breakout never ranks as ready
    rows.push({ o, dir, q, rsi: a.r });
  }
  rows.sort((x, y) => y.q - x.q);
  body.innerHTML = rows.length ? rows.map((r, i) => `<tr class="clickable" onclick="selectOtc(${OTC_PAIRS.indexOf(r.o)})"><td>${i + 1}</td><td><b>${r.o.label}</b></td><td class="${r.dir === 'CALL' ? 'up' : 'down'}" style="font-weight:800">${r.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</td><td style="font-weight:800">${r.q}</td><td>${r.rsi.toFixed(1)}</td></tr>`).join('')
    : '<tr><td colspan="5" style="color:#93a2c0">OTC ক্যান্ডেল আসেনি — ইন্টারনেট / key চেক করো।</td></tr>';
  if (upd) upd.textContent = 'শেষ আপডেট: ' + dhakaTime() + ' (ঢাকা)';
  if (btn) btn.disabled = false;
}

/* ================= Money management ================= */
function calcMM() {
  const bal = parseFloat($('mmBalance').value);
  const risk = parseFloat($('mmRisk').value);
  const out = $('mmOut'), note = $('mmNote');
  if (!bal || bal <= 0) { out.textContent = 'ব্যালান্স বসাও আগে (যেমন 100)।'; note.textContent = ''; return; }
  const r = (!risk || risk <= 0) ? 2 : risk;
  const stake = Math.max(1, Math.round(bal * r / 100 * 100) / 100);
  try { localStorage.setItem('tradepulse_mm', JSON.stringify({ bal, risk: r })); } catch (e) {}
  out.innerHTML = `প্রতি ট্রেডে স্টেক: <span class="up">$${stake.toFixed(2)}</span> <span style="font-size:13px;color:#93a2c0">(ব্যালান্স $${bal} × ${r}%)</span>`;
  note.textContent = `পরপর ৩টা LOSS হলে মোট ক্ষতি হবে $${(stake * 3).toFixed(2)}। হারলে স্টেক বাড়িও না — একই স্টেকে থাকো।`;
}

/* ================= Pair screener ================= */
async function scanAll() {
  const btn = $('scanBtn'), prog = $('scanProg'), body = $('scanBody');
  btn.disabled = true;
  const rows = [];
  const targets = [];
  PAIRS.forEach(p => { if (p.engine === 'binance') targets.push({ key: p.sym, kind: 'bin', p }); });
  if (otcKey) OTC_PAIRS.forEach(o => targets.push({ key: o.label, kind: 'otc', o }));
  let done = 0;
  for (const t of targets) {
    prog.textContent = `স্ক্যান চলছে… ${done + 1}/${targets.length}`;
    let cs = null;
    try {
      if (t.kind === 'bin') {
        const d = await binGet('/api/v3/klines?symbol=' + t.p.bin + '&interval=5m&limit=100');
        if (Array.isArray(d) && d.length >= 30) cs = d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
      } else {
        cs = await fetchOtcCandlesFor(t.o.otc, '5');
      }
    } catch (e) { cs = null; }
    if (cs) {
      const a = analyze(cs.map(x => x.c));
      if (a) {
        const dir = a.up ? 'CALL' : 'PUT';
        const proxy = analyzeProxyFilters(cs, dir);
        const { q } = computeQuality(cs, dir, a, { pat: detectPattern(cs), sr: supportResistance(cs), ad: adx(cs), div: detectDivergence(cs), tfAgree: null, newsMin: newsProximity(), proxy });
        rows.push({ pair: t.key, up: a.up, dir, conf: a.conf, q, exp: 2, choppy: classifyRegime(cs, a).choppy, breakoutBlock: proxy.breakoutBlock, rsi: a.r, score: a.score, src: t.kind === 'bin' ? 'Binance' : 'OTCharts', target: t });
      }
    }
    done++;
  }
  rows.sort((x, y) => y.q - x.q);
  const all = rows;
  renderScanTop(rows);
  body.innerHTML = all.length ? all.map(r => {
    const dir = r.up ? '<span class="up" style="font-weight:800">▲ CALL</span>' : '<span class="down" style="font-weight:800">▼ PUT</span>';
    const click = r.target ? (r.target.kind === 'bin' ? `onclick="selectPair(${PAIRS.indexOf(r.target.p)})"` : `onclick="selectOtc(${OTC_PAIRS.indexOf(r.target.o)})"`) : '';
    return `<tr class="clickable" ${click}><td><b>${r.pair}</b></td><td>${dir}</td><td>${r.conf}%</td><td>${r.rsi.toFixed(1)}</td><td>${r.src}</td></tr>`;
  }).join('') : '<tr><td colspan="5" style="color:#93a2c0">লাইভ সিগন্যাল পাওয়া যায়নি — OTC key / ইন্টারনেট চেক করো।</td></tr>';
  prog.textContent = `স্ক্যান শেষ ${dhakaTime()} (ঢাকা) — ${rows.length}টি পেয়ারে লাইভ ডেটা পাওয়া গেছে।`;
  btn.disabled = false;
}

/* ================= Currency strength meter ================= */
function renderStrength() {
  const el = $('strengthBars'), call = $('strengthCallout');
  if (!fxRates || !fxBase) { el.innerHTML = '<div class="note">কারেন্সি ডেটা আসছে…</div>'; return; }
  const CCYS = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF'];
  const scores = CCYS.map(c => {
    let sum = 0, n = 0;
    CCYS.forEach(o => {
      if (o === c) return;
      const cur = (c === 'USD' ? 1 : fxRates[c]) / (o === 'USD' ? 1 : fxRates[o]);
      const base = (c === 'USD' ? 1 : fxBase[c]) / (o === 'USD' ? 1 : fxBase[o]);
      if (cur && base) { sum += (cur / base - 1) * 100; n++; }
    });
    return { c, s: n ? sum / n : 0 };
  });
  const max = Math.max(...scores.map(x => Math.abs(x.s)), 0.01);
  const sorted = [...scores].sort((a, b) => b.s - a.s);
  call.innerHTML = `সবচেয়ে শক্তিশালী: <span class="up" style="font-weight:800">${sorted[0].c}</span> &nbsp;·&nbsp; সবচেয়ে দুর্বল: <span class="down" style="font-weight:800">${sorted[sorted.length - 1].c}</span>`;
  el.innerHTML = scores.map(x => {
    const w = Math.round((Math.abs(x.s) / max) * 100);
    const col = x.s >= 0 ? '#00d68f' : '#ff4565';
    return `<div style="display:flex;align-items:center;gap:10px;margin:7px 0;font-size:14px">
      <span style="width:38px;font-weight:800">${x.c}</span>
      <span style="flex:1;height:9px;background:rgba(255,255,255,.08);border-radius:6px;overflow:hidden"><i style="display:block;height:100%;width:${Math.max(w, 4)}%;background:${col}"></i></span>
      <span style="width:64px;text-align:right;font-variant-numeric:tabular-nums;font-weight:700">${x.s >= 0 ? '+' : ''}${x.s.toFixed(2)}%</span></div>`;
  }).join('');
}

/* ================= RSI heatmap ================= */
async function renderHeatmap() {
  const body = $('heatBody');
  if (!body) return;
  const rows = [];
  for (const p of PAIRS) {
    if (p.engine === 'binance') {
      const d = await binGet('/api/v3/klines?symbol=' + p.bin + '&interval=15m&limit=100');
      if (Array.isArray(d) && d.length >= 30) {
        const r = rsi(d.map(k => +k[4]));
        rows.push({ pair: p.sym, rsi: r, live: true });
        continue;
      }
      rows.push({ pair: p.sym, rsi: null, live: false });
    }
    // Reference (TV-only) pairs have no keyless candle source — no faked RSI.
  }
  if (otcKey) {
    for (const o of OTC_PAIRS) {
      const cs = await fetchOtcCandlesFor(o.otc, '15');
      if (cs && cs.length >= 30) rows.push({ pair: o.label, rsi: rsi(cs.map(x => x.c)), live: true });
      else rows.push({ pair: o.label, rsi: null, live: false });
    }
  }
  body.innerHTML = rows.map(r => {
    if (r.rsi == null) return `<tr><td><b>${r.pair}</b></td><td>—</td><td style="color:#93a2c0">ডেটা নেই</td></tr>`;
    const st = r.rsi >= 70 ? ['ওভারবট ', '#ff4565'] : r.rsi <= 30 ? ['ওভারসোল্ড ', '#00d68f'] : r.rsi >= 60 ? ['শক্তিশালী', '#ffb020'] : r.rsi <= 40 ? ['দুর্বল', '#ffb020'] : ['নিরপেক্ষ', '#93a2c0'];
    return `<tr><td><b>${r.pair}</b></td><td style="font-weight:800;color:${st[1]}">${r.rsi.toFixed(1)}</td><td style="color:${st[1]}">${st[0]}</td></tr>`;
  }).join('');
}

/* ================= Mini backtest ================= */
async function runBacktest() {
  const btn = $('btBtn'), res = $('btResult'), det = $('btDetail');
  btn.disabled = true;
  res.textContent = 'ব্যাকটেস্ট চলছে…';
  det.textContent = '';
  const isOtc = activeOtc >= 0;
  const label = isOtc ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  let cs = null;
  try {
    if (isOtc) cs = await fetchOtcCandlesFor(OTC_PAIRS[activeOtc].otc, tf);
    else if (PAIRS[active].engine === 'binance') {
      const d = await binGet('/api/v3/klines?symbol=' + PAIRS[active].bin + '&interval=' + BIN_TF[tf] + '&limit=100');
      if (Array.isArray(d) && d.length >= 30) cs = d.map(k => ({ o: +k[1], h: +k[2], l: +k[3], c: +k[4], t: k[0] }));
    }
  } catch (e) { cs = null; }
  if (!cs || cs.length < 40) {
    res.textContent = ' ব্যাকটেস্ট করা যায়নি — এই পেয়ারের ক্যান্ডেল ডেটা নেই (ফরেক্স পেয়ারে TradingView দেখো)।';
    btn.disabled = false;
    return;
  }
  const closes = cs.map(c => c.c);
  let wins = 0, losses = 0;
  for (let i = 30; i < closes.length - 1; i++) {
    const a = analyze(closes.slice(0, i + 1));
    if (!a) continue;
    const next = closes[i + 1], cur = closes[i];
    if ((a.up && next > cur) || (!a.up && next < cur)) wins++; else losses++;
  }
  const total = wins + losses;
  const pct = total ? Math.round((wins / total) * 100) : 0;
  res.innerHTML = `${label} · ${tf === '60' ? '1h' : tf + 'm'} — <span class="${pct >= 55 ? 'up' : 'down'}">${pct}% জিততো</span> (${wins} WIN / ${losses} LOSS, মোট ${total} সিগন্যাল)`;
  det.textContent = `গত ${cs.length}টা ক্যান্ডেলে পরীক্ষা করা হয়েছে। এটা শুধু অতীতের হিসাব — ভবিষ্যতে একই ফল হবে, এমন কোনো গ্যারান্টি নেই।`;
  btn.disabled = false;
}

/* ================= Trade journal ================= */
function loadJournal() { return lsGet('tradepulse_journal', []); }
function saveJournal(j) { lsSet('tradepulse_journal', j); }
function fillJournalPairs() {
  const list = $('jPairList');
  if (!list) return;
  list.innerHTML = [...PAIRS.map(p => p.sym), ...OTC_PAIRS.map(o => o.label)].map(s => `<option value="${s}"></option>`).join('');
}
function addJournal(res) {
  const amt = parseFloat($('jAmt').value);
  if (!amt || amt <= 0) { alert('অ্যামাউন্ট বসাও (যেমন 5)।'); return; }
  const pair = ($('jPair').value || '').trim();
  if (!pair) { alert('মার্কেটের নাম বসাও (যেমন EUR/USD)।'); return; }
  const j = loadJournal();
  j.unshift({ t: Date.now(), pair, dir: $('jDir').value, exp: $('jExp').value, amt,
    res: res === 'LOSS' ? 'LOSS' : 'WIN', mkt: $('jMkt') ? $('jMkt').value : '' });
  saveJournal(j);
  $('jAmt').value = '';
  renderJournal(); renderLossGuard(true);
}
function delJournal(i) {
  const j = loadJournal();
  j.splice(i, 1);
  saveJournal(j);
  renderJournal(); renderLossGuard(false);
if (typeof initTheme === 'function') initTheme();
}
function renderJournal() {
  const j = loadJournal();
  const sum = $('jSummary');
  if (typeof renderDailySummary === 'function') renderDailySummary();
  if (typeof renderMyTrades === 'function') renderMyTrades();
  if (!j.length) {
    sum.textContent = 'এখনো কোনো ট্রেড লেখা হয়নি।';
    $('jList').innerHTML = '';
    return;
  }
  const wins = j.filter(x => x.res === 'WIN').length;
  const profit = j.filter(x => x.res === 'WIN').reduce((a, x) => a + x.amt * 0.8, 0);
  const loss = j.filter(x => x.res === 'LOSS').reduce((a, x) => a + x.amt, 0);
  const net = profit - loss;
  sum.innerHTML = `মোট ট্রেড: ${j.length} · উইন রেট: ${Math.round((wins / j.length) * 100)}% (${wins} WIN / ${j.length - wins} LOSS) · নেট: <span class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : ''}$${net.toFixed(2)}</span>`;
  $('jList').innerHTML = j.map((x, i) => `<div class="hist-row"><span class="t">${dhakaDateTime(x.t)}</span><b>${x.pair}</b>${x.mkt ? `<span class="win-badge pend">${x.mkt}</span>` : ''}
    <span class="${x.dir === 'CALL' ? 'up' : 'down'}" style="font-weight:800">${x.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</span>
    <span>${x.exp} মিনিট</span><span>$${x.amt}</span>
    <span class="win-badge ${x.res === 'WIN' ? 'win' : 'loss'}">${x.res === 'WIN' ? 'WIN '+tpIcon('check')+'' : 'LOSS '+tpIcon('x')+''}</span>
    <button style="margin-left:auto;background:none;border:none;color:#ff4565;cursor:pointer;font-size:15px" onclick="delJournal(${i})" title="মুছে ফেলো"></button></div>`).join('');
}
function clearJournal() { if (confirm('আমার ট্রেডের সব হিসাব মুছে যাবে — নিশ্চিত?')) { saveJournal([]); renderJournal(); renderLossGuard(false); } }
function exportJournalCSV() {
  const j = loadJournal();
  if (!j.length) { alert('এখনো কোনো ট্রেড নেই — আগে ট্রেড যোগ করো।'); return; }
  downloadCSV('tradepulse-my-trades.csv', [['Time (Dhaka)', 'Pair', 'Market', 'Direction', 'Expiry (min)', 'Amount ($)', 'Result'],
    ...j.map(x => [new Date(x.t).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' }), x.pair, x.mkt || '', x.dir, x.exp, x.amt, x.res])]);
}

/* ================= Market news (impact panel) ================= */
function tzOffsetMs(tz, date) {
  const dtf = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = {};
  dtf.formatToParts(date).forEach(x => { p[x.type] = x.value; });
  return Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second) - date.getTime();
}
function etToUtcMs(dateStr, timeStr) {
  const m = dateStr.match(/(\d{1,2})-(\d{1,2})-(\d{4})/);
  const t = timeStr.match(/(\d{1,2}):(\d{2})(am|pm)/i);
  if (!m || !t) return null;
  let h = +t[1]; if (t[3].toLowerCase() === 'pm' && h !== 12) h += 12; if (t[3].toLowerCase() === 'am' && h === 12) h = 0;
  const wall = Date.UTC(+m[3], +m[1] - 1, +m[2], h, +t[2]);
  return wall - tzOffsetMs('America/New_York', new Date(wall));
}
function parseNum(s) {
  if (s == null) return null;
  const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}
const CCY_PAIR_HINTS = {
  USD: [['EUR/USD', 'PUT'], ['GBP/USD', 'PUT'], ['AUD/USD', 'PUT'], ['NZD/USD', 'PUT'], ['USD/JPY', 'CALL'], ['USD/CAD', 'CALL'], ['XAU/USD', 'PUT']],
  EUR: [['EUR/USD', 'CALL']],
  GBP: [['GBP/USD', 'CALL']],
  JPY: [['USD/JPY', 'PUT']],
  AUD: [['AUD/USD', 'CALL']],
  CAD: [['USD/CAD', 'PUT']],
  NZD: [['NZD/USD', 'CALL']],
};
function hintFor(ccy, stronger) {
  const map = CCY_PAIR_HINTS[ccy];
  if (!map) return null;
  return map.map(([pair, dir]) => ({ pair, dir: stronger ? dir : (dir === 'CALL' ? 'PUT' : 'CALL') }));
}
async function fetchNewsImpact() {
  const el = $('newsImpact');
  try {
    const r = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (!Array.isArray(d)) throw new Error('bad data');
    const now = Date.now();
    const upcoming = d
      .filter(e => (e.impact || '') === 'High' && e.date && e.time)
      .map(e => ({ ...e, utc: etToUtcMs(e.date, e.time) }))
      .filter(e => e.utc != null && e.utc > now - 60 * 60 * 1000 && e.utc < now + 24 * 60 * 60 * 1000)
      .sort((a, b) => a.utc - b.utc)
      .slice(0, 6);
    newsEvents = upcoming; // stored for the news filter (signals within 5 min of a HIGH event)
    if (!upcoming.length) {
      el.innerHTML = '<div class="note">আগামী ২৪ ঘণ্টায় কোনো HIGH-impact ইভেন্ট নেই। ক্যালেন্ডার উইজেটে সব ইভেন্ট দেখো।</div>';
      return;
    }
    el.innerHTML = upcoming.map(e => {
      const ccy = { US: 'USD', EU: 'EUR', GB: 'GBP', JP: 'JPY', AU: 'AUD', CA: 'CAD', NZ: 'NZD', CH: 'CHF' }[e.country] || e.country || '';
      const fc = parseNum(e.forecast), pv = parseNum(e.previous);
      let hint = '';
      if (fc != null && pv != null && ccy) {
        const stronger = fc > pv;
        const hints = hintFor(ccy, stronger);
        if (hints) {
          hint = `<div class="hint">আভাস: <span class="${stronger ? 'up' : 'down'}">${ccy} ${stronger ? 'শক্তিশালী' : 'দুর্বল'} হতে পারে</span> → ` +
            hints.map(h => `${h.pair} <span class="${h.dir === 'CALL' ? 'up' : 'down'}">${h.dir}</span>`).join(' · ') +
            ` <span style="color:#93a2c0;font-weight:600">(আভাস মাত্র)</span></div>`;
        }
      }
      const dhaka = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(e.utc));
      return `<div class="news-item"><div class="nm">${e.title || 'ইভেন্ট'} <span class="win-badge" style="background:rgba(255,69,101,.15);color:#ff4565">HIGH</span></div>
        <div class="meta">${dhaka} (ঢাকা) · ${ccy} · Forecast: ${e.forecast || '—'} · Previous: ${e.previous || '—'}</div>${hint}</div>`;
    }).join('');
  } catch (e) {
    el.innerHTML = '<div class="note">'+tpIcon('news')+' নিউজ ডেটা আসেনি — ইন্টারনেট চেক করো, তারপর পেজ রিফ্রেশ করো। ক্যালেন্ডার উইজেটে ইভেন্ট দেখা যাবে।</div>';
  }
}

/* ================= OTCharts (Quotex OTC) ================= */
function saveOtcKey() {
  const k = $('otcKey').value.trim();
  if (!k) { $('otcStatus').textContent = 'key বসাও আগে।'; return; }
  otcKey = k; otcChecked = false; otcLive = false; renderOtcKeyState();
  try { localStorage.setItem('tradepulse_otc_key', k); } catch (e) {}
  $('otcStatus').textContent = 'চেক করা হচ্ছে…';
  $('otcKey').value = '';
  fetchOtc(true);
}
function clearOtcKey() {
  otcKey = ''; otcLive = false; otcChecked = false; renderOtcKeyState();
  try { localStorage.removeItem('tradepulse_otc_key'); } catch (e) {}
  otcCandles = {}; otcPrices = {};
  $('otcStatus').textContent = 'key মোছা হয়েছে।';
  renderOtcGrid(); renderPairs();
  if (activeOtc >= 0) selectPair(0);
}
function renderOtcGrid() {
  if (!otcKey) {
    $('otcGrid').innerHTML = '<div style="font-size:13px;color:#93a2c0">OTC ডেটা দেখতে উপরে key বসাও।</div>';
    return;
  }
  $('otcGrid').innerHTML = OTC_PAIRS.map((o, i) => {
    const cs = otcCandles[o.otc] || [];
    let sig = '—';
    if (cs.length >= 30) {
      const a = analyze(cs.map(x => x.c));
      if (a) sig = a.up ? '▲ CALL ' + a.conf + '%' : '▼ PUT ' + a.conf + '%';
    }
    return `<div class="otc-card ${i === activeOtc ? 'active' : ''}" onclick="selectOtc(${i})">
      <div class="sym">${o.label}</div>
      <div class="prc">${fmt(o.dec, otcPrices[o.otc])}</div>
      <div class="sig ${sig.includes('CALL') ? 'up' : sig.includes('PUT') ? 'down' : ''}">${sig}</div>
    </div>`;
  }).join('');
}
async function fetchOtc(validate) {
  if (!otcKey) return;
  let ok = false;
  for (const o of OTC_PAIRS) {
    try {
      const r = await fetch('https://otcharts.com/v1/candles?venue=quotex&symbol=' + o.otc + '&tf=' + OTC_TF[tf] + '&limit=100', {
        headers: { 'Authorization': 'Bearer ' + otcKey }
      });
      if (!r.ok) { if (validate) $('otcStatus').textContent = 'key ঠিক না (HTTP ' + r.status + ') — otcharts.com থেকে নতুন key নাও।'; continue; }
      const d = await r.json();
      if (d.candles && d.candles.length) {
        otcCandles[o.otc] = d.candles.map(c => ({ o: c.open, h: c.high, l: c.low, c: c.close, t: c.time * 1000 }));
        otcPrices[o.otc] = d.candles[d.candles.length - 1].close;
        ok = true;
      }
    } catch (e) { /* offline or bad key */ }
  }
  otcLive = ok; otcChecked = true; renderOtcKeyState();
  if (validate) $('otcStatus').textContent = ok ? 'key ঠিক আছে — OTC লাইভ ডেটা চালু!' : ' key দিয়ে ডেটা আসেনি — key/ইন্টারনেট চেক করো।';
  renderOtcGrid(); renderPairs();
  if (activeOtc >= 0) {
    const o = OTC_PAIRS[activeOtc];
    candles = otcCandles[o.otc] || [];
    if (candles.length) { drawChart(); updateSignal(candles, 'OTCharts OTC লাইভ ক্যান্ডেল (নিজের ইঞ্জিন)'); renderPattern(); }
    updateHeader();
    refreshExpiryPanel();
  }
}

/* ================= Timeframe buttons ================= */
document.querySelectorAll('#tfBtns span').forEach(el => {
  el.addEventListener('click', () => {
    document.querySelectorAll('#tfBtns span').forEach(x => x.classList.remove('on'));
    el.classList.add('on');
    tf = el.dataset.tf;
    loadTV(); refreshEngine(); computeConfluence();
  });
});

/* ================= Init ================= */
if (otcKey) $('otcKey').placeholder = 'key সেভ করা আছে (বদলাতে নতুন key বসাও)';
$('soundBtn').textContent = soundOn ? 'সাউন্ড অন' : 'সাউন্ড অফ';
const _thr = $('scoreThreshold'); if (_thr) _thr.value = qualityThreshold;
const _thv = $('scoreThresholdVal'); if (_thv) _thv.textContent = qualityThreshold;
const _eab = $('earlyAlertBtn'); if (_eab) _eab.textContent = earlyAlertOn ? 'আগাম অ্যালার্ট: চালু' : 'আগাম অ্যালার্ট: বন্ধ';
const _omb = $('oneMinBtn'); if (_omb) { _omb.textContent = oneMinMode ? '১ মিনিট মোড: চালু' : '১ মিনিট মোড: বন্ধ'; _omb.classList.toggle('onemin-on', oneMinMode); }
renderOneMinStatus();
const _mm = lsGet('tradepulse_mm', null);
if (_mm) { if ($('mmBalance')) $('mmBalance').value = _mm.bal; if ($('mmRisk')) $('mmRisk').value = _mm.risk; }
renderPairs(); renderOtcGrid(); renderOtcKeyState(); updateHeader(); tickClock(); loadTV(); loadCalendar();
const _vb = $('voiceBtn'); if (_vb) _vb.innerHTML = tpIcon('volume') + (voiceOn ? ' ভয়েস অ্যালার্ট: চালু' : ' ভয়েস অ্যালার্ট: বন্ধ');
const _oab = $('overlapAlertBtn'); if (_oab) _oab.innerHTML = tpIcon(overlapAlertOn ? 'bell' : 'bell-off') + (overlapAlertOn ? ' Overlap অ্যালার্ট: চালু' : ' Overlap অ্যালার্ট: বন্ধ');
const _lg = lsGet('tradepulse_loss_limit', null);
if (_lg) { if ($('lgLimitAmt') && _lg.amt) $('lgLimitAmt').value = _lg.amt; if ($('lgLimitPct') && _lg.pct) $('lgLimitPct').value = _lg.pct; }
renderLossGuard(false);
if (typeof initTabs === 'function') initTabs();
setTimeout(scanAll, 4000); // first top-3 scan shortly after load
refreshEngine(); computeConfluence(); renderPattern(); renderHistory(); renderJournal(); fillJournalPairs(); renderHeatmap(); renderRanking(false);
fetchFx(); fetchGold(); fetchCryptoPrices(); fetchOtc(); fetchNewsImpact(); fetchOrderFlow(true); refreshExpiryPanel();
setInterval(tickClock, 1000);
setInterval(tickEarly, 1000);
setInterval(fetchFx, 30000);
setInterval(fetchGold, 30000);
setInterval(fetchCryptoPrices, 5000);
setInterval(fetchOrderFlow, 5000);
setInterval(refreshEngine, 30000);
setInterval(refreshExpiryPanel, 30000);
setInterval(computeConfluence, 60000);
setInterval(fetchOtc, 60000);
setInterval(renderRanking, 60000);
setInterval(resolveOutcomes, 30000);
setInterval(scanAll, 120000);
setInterval(fetchNewsImpact, 30 * 60 * 1000);

/* PWA: service worker + self-update (only on http/https — not file:// previews).
   When a new version takes over, reload ONCE automatically so Master always
   sees the latest app without clearing cache. sessionStorage flag prevents
   reload loops; first install (no previous controller) never reloads. */
var APP_VERSION = 'v23';
function shouldReloadForUpdate(hadController, alreadyReloaded) {
  return !!hadController && !alreadyReloaded;
}
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
  var hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    var done = false;
    try { done = sessionStorage.getItem('tp_sw_reloaded') === '1'; } catch (e) {}
    if (shouldReloadForUpdate(hadController, done)) {
      try { sessionStorage.setItem('tp_sw_reloaded', '1'); } catch (e) {}
      location.reload();
    }
  });
  navigator.serviceWorker.register('sw.js').then(function (reg) {
    function checkUpdate() { try { reg.update(); } catch (e) {} }
    checkUpdate();
    setInterval(checkUpdate, 30 * 60 * 1000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') checkUpdate();
    });
  }).catch(function () {});
}
