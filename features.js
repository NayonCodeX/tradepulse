/* TradePulse advanced features: OTCharts key state, top-3 scanner,
   Bengali voice alert, loss guard, London+NY overlap alert,
   "ভালো মার্কেট" announcement (which market is good, named).
   Loaded before app.js; uses its helpers ($, lsGet, journal, alerts)
   at call time. Split out so each file stays under deploy limits. */
"use strict";
/* ================= Advanced features =================
   1 OTCharts key state · 3 scanner top-3 · 4 Bengali voice alert
   5 loss guard · 6 London+NY overlap best-time alert.
   (2 accuracy report lives with signal history above.) */

/* ---- 1. OTCharts key status (key stays in localStorage, sent only to OTCharts) ---- */
let otcLive = false, otcChecked = false;
function renderOtcKeyState() {
  const el = $('otcKeyState');
  if (!el) return;
  if (!otcKey) { el.className = 'state-pill bad'; el.innerHTML = tpDot('#ff4565') + 'key নেই — OTC লাইভ ডেটা বন্ধ (সিগন্যাল অনুমানভিত্তিক)'; }
  else if (!otcChecked) { el.className = 'state-pill warn'; el.innerHTML = tpDot('#ffb020') + 'key আছে — যাচাই হচ্ছে…'; }
  else if (otcLive) { el.className = 'state-pill ok'; el.innerHTML = tpDot('#00d68f') + 'key আছে — OTC লাইভ ডেটা চালু'; }
  else { el.className = 'state-pill warn'; el.innerHTML = tpDot('#ffb020') + 'key আছে কিন্তু ডেটা আসছে না — key/ইন্টারনেট চেক করো'; }
}

/* ---- 3. All-pair scanner: only the top 3 that truly qualify ---- */
let lastScanAt = 0; // when the scanner last produced rows (freshness for best-market pick)
function pickTopSignals(rows, threshold, newsMin) {
  if (newsMin != null && Math.abs(newsMin) <= 5) return { top: [], blocked: 'news' };
  const ok = rows.filter(r => r.q >= threshold && !r.choppy && !r.breakoutBlock);
  ok.sort((a, b) => b.q - a.q);
  return { top: ok.slice(0, 3), blocked: null };
}
function renderScanTop(rows) {
  lastScanRows = rows || [];
  lastScanAt = Date.now();
  if (typeof renderCompare === 'function') renderCompare();
  const el = $('scanTop');
  if (!el) return;
  const { top, blocked } = pickTopSignals(rows, qualityThreshold, newsProximity());
  if (!top.length) {
    el.innerHTML = '<div class="scan-empty">' + (blocked === 'news'
      ? 'বড় নিউজ কাছাকাছি — এখন ভালো সিগন্যাল নেই, অপেক্ষা করো।'
      : 'এখন ভালো সিগন্যাল নেই — অপেক্ষা করো। স্কোর ' + qualityThreshold + '+ হলেই এখানে জ্বলবে।') + '</div>';
    refreshBestMarketBar();
    return;
  }
  const bn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  el.innerHTML = top.map((r, i) => {
    const click = r.target ? (r.target.kind === 'bin' ? `onclick="selectPair(${PAIRS.indexOf(r.target.p)})"` : `onclick="selectOtc(${OTC_PAIRS.indexOf(r.target.o)})"`) : '';
    return `<div class="scan-row ${r.up ? 'call' : 'put'}" ${click}>
      <span class="rank">#${bn(i + 1)}</span><span class="pair-name">${r.pair}</span>
      <span class="dir">${r.up ? '▲ UP · CALL' : '▼ DOWN · PUT'}</span>
      <span class="meta">expiry ${bn(r.exp)} মিনিট · স্কোর ${bn(r.q)}/১০০ · ${r.src}</span></div>`;
  }).join('');
  refreshBestMarketBar();
}

/* ---- 3b. "ভালো মার্কেট" announcement: when a signal fires, name the
   good market — pair name + OTC / Real Market tag, Quotex-style.
   Scanner top pick (when fresh) vs the selected pair's own signal,
   whichever is stronger; honest "none" when nothing qualifies.
   Type comes from the pair's own label/data source, never guessed:
   OTC-labelled / OTCharts-fed = OTC, Binance/real-data = Real Market,
   unknown = no tag. ---- */
const SCAN_FRESH_MS = 5 * 60 * 1000;
function marketTypeOf(pair, src, kind) {
  if (kind === 'otc' || src === 'OTCharts' || /\(OTC\)/.test(String(pair || ''))) return 'OTC';
  if (kind === 'bin' || src === 'Binance') return 'Real Market';
  return null;
}
function marketDisplayName(m) {
  if (!m || !m.pair) return '';
  if (!m.type) return m.pair;
  if (m.pair.indexOf('(' + m.type + ')') >= 0) return m.pair; // label already tagged
  return m.pair + ' (' + m.type + ')';
}
function bestMarketPick(scanRows, threshold, newsMin, now, scanAt) {
  if (!scanRows || !scanRows.length || !scanAt || now - scanAt > SCAN_FRESH_MS) return null;
  const { top } = pickTopSignals(scanRows, threshold, newsMin);
  if (!top.length) return null;
  const r = top[0];
  return {
    pair: r.pair, dir: r.dir || (r.up ? 'CALL' : 'PUT'), exp: r.exp || 2, q: r.q,
    type: marketTypeOf(r.pair, r.src, r.target && r.target.kind)
  };
}
function announceMarket(input) {
  // input: {scanRows, scanAt, now, threshold, newsMin, selected, oneMinBlocked}
  // selected: {pair, dir, exp, q, type} | null (the firing signal, if any)
  const bn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  if (input.oneMinBlocked) {
    return { kind: 'none', market: null,
      text: 'এখন কোনো মার্কেট ভালো না — ১ মিনিট মোডে এই candle ছেড়ে দাও, অপেক্ষা করো।' };
  }
  const pick = bestMarketPick(input.scanRows, input.threshold, input.newsMin, input.now, input.scanAt);
  const sel = input.selected && input.selected.pair ? input.selected : null;
  let market = null, kind = 'none';
  if (pick && (!sel || pick.q >= sel.q)) { market = pick; kind = 'best'; }
  else if (sel) { market = sel; kind = 'selected'; }
  if (!market) {
    return { kind: 'none', market: null,
      text: 'এখন কোনো মার্কেট ভালো না — অপেক্ষা করো।' };
  }
  const dirTxt = market.dir === 'CALL' ? 'UP · CALL' : 'DOWN · PUT';
  return { kind, market,
    text: 'ভালো মার্কেট: ' + marketDisplayName(market) + ' — ' + dirTxt +
      ', expiry ' + bn(market.exp) + ' মিনিট, স্কোর ' + bn(market.q) };
}
let currentBestMarket = null; // last announcement {kind, market, text}
function renderBestMarket(selected, oneMinBlocked) {
  const ann = announceMarket({
    scanRows: (typeof lastScanRows !== 'undefined' ? lastScanRows : []),
    scanAt: lastScanAt, now: Date.now(),
    threshold: qualityThreshold, newsMin: newsProximity(),
    selected: selected || null, oneMinBlocked: !!oneMinBlocked
  });
  currentBestMarket = ann;
  const el = $('bestMarketBar');
  if (el) {
    el.className = 'best-market ' + (ann.market ? (ann.market.dir === 'CALL' ? 'call' : 'put') : 'none');
    el.innerHTML = ann.text +
      '<small>সিগন্যাল এলে এখানে বলা হবে কোন মার্কেটটা এখন সবচেয়ে ভালো — নাম আর OTC/Real Marketসহ। স্ক্যানার আর এখনকার সিগন্যাল মিলিয়ে ঠিক হয়; ভালো না হলে সৎভাবে অপেক্ষা করতে বলবে।</small>';
  }
  return ann;
}
function refreshBestMarketBar() {
  const sel = (typeof currentSignal !== 'undefined' && currentSignal)
    ? { pair: currentSignal.pair, dir: currentSignal.dir, exp: currentSignal.exp, q: currentSignal.q, type: currentSignal.type }
    : null;
  // ১ মিনিট মোডে gate পাস করা সিগন্যাল না থাকলে কোনো মার্কেটের নাম বলা হবে না
  const blocked = !sel && typeof oneMinMode !== 'undefined' && oneMinMode;
  return renderBestMarket(sel, blocked);
}

/* ---- 4. Bengali voice alert (optional, page must stay open) ---- */
let voiceOn = false;
try { voiceOn = localStorage.getItem('tradepulse_voice') === 'on'; } catch (e) {}
function voiceText(label, dir, exp, type) {
  // "ভালো মার্কেট EUR USD OTC, UP, দুই মিনিট expiry" /
  // "ভালো মার্কেট BTC USD Real Market, UP, ..."
  let pair = String(label).replace(/\s*\((OTC|Real Market)\)\s*/g, ' ').replace('/', ' ').trim();
  const tag = type || marketTypeOf(label, null, null);
  if (tag) pair += ' ' + tag;
  const words = { 1: 'এক', 2: 'দুই', 3: 'তিন', 4: 'চার', 5: 'পাঁচ' };
  return 'ভালো মার্কেট ' + pair + ', ' + (dir === 'CALL' ? 'UP' : 'DOWN') + ', ' + (words[exp] || exp) + ' মিনিট expiry';
}
function speakText(text) {
  try {
    if (!('speechSynthesis' in window)) return false;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'bn-BD'; u.rate = 0.95;
    const v = speechSynthesis.getVoices().find(x => /^bn[-_]BD/i.test(x.lang)) ||
              speechSynthesis.getVoices().find(x => /^bn/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return true;
  } catch (e) { return false; }
}
function speakSignal(label, dir, exp, type) {
  if (!voiceOn) return;
  speakText(voiceText(label, dir, exp, type));
}
function toggleVoice() {
  voiceOn = !voiceOn;
  try { localStorage.setItem('tradepulse_voice', voiceOn ? 'on' : 'off'); } catch (e) {}
  const b = $('voiceBtn');
  if (b) b.innerHTML = tpIcon('volume') + (voiceOn ? ' ভয়েস অ্যালার্ট: চালু' : ' ভয়েস অ্যালার্ট: বন্ধ');
  if (voiceOn && !speakText('ভয়েস অ্যালার্ট চালু হয়েছে')) {
    if (b) b.innerHTML = tpIcon('volume') + ' ভয়েস এই ব্রাউজারে নেই';
  }
}

/* ---- 5. Loss guard (daily limit + consecutive-loss warning, no martingale) ---- */
function dhakaDateStr(ts) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));
}
function lossGuardState(journal, limit, todayStr) {
  const today = journal.filter(x => dhakaDateStr(x.t) === todayStr);
  let net = 0;
  today.forEach(x => { net += x.res === 'WIN' ? x.amt * 0.8 : -x.amt; });
  let consec = 0;
  for (const x of today) { if (x.res === 'LOSS') consec++; else break; } // journal is newest-first
  return {
    trades: today.length, net: Math.round(net * 100) / 100, consecLosses: consec,
    limit: limit || 0,
    limitHit: !!(limit && limit > 0 && net <= -limit),
    warn3: consec >= 3
  };
}
function effectiveLossLimit() {
  const cfg = lsGet('tradepulse_loss_limit', null) || {};
  if (cfg.amt > 0) return cfg.amt;
  const mm = lsGet('tradepulse_mm', null) || {};
  if (cfg.pct > 0 && mm.bal > 0) return Math.round(mm.bal * cfg.pct) / 100;
  return 0;
}
function saveLossLimit() {
  const amt = parseFloat($('lgLimitAmt').value) || 0;
  const pct = parseFloat($('lgLimitPct').value) || 0;
  lsSet('tradepulse_loss_limit', { amt, pct });
  renderLossGuard(false);
}
function lgQuick(res) {
  const amt = parseFloat($('lgAmt').value);
  if (!amt || amt <= 0) { alert('ট্রেডের অ্যামাউন্ট বসাও (যেমন 5)।'); return; }
  const label = activeOtc >= 0 ? OTC_PAIRS[activeOtc].label : PAIRS[active].sym;
  const j = loadJournal();
  j.unshift({ t: Date.now(), pair: label, dir: 'CALL', exp: suggestExpiry(), amt, res });
  saveJournal(j);
  renderJournal();
  renderLossGuard(true);
}
function renderLossGuard(announce) {
  const st = $('lgStatus'), warn = $('lgWarn');
  if (!st || !warn) return;
  const g = lossGuardState(loadJournal(), effectiveLossLimit(), dhakaDateStr(Date.now()));
  const bn = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  st.innerHTML = 'আজকের ট্রেড: ' + bn(g.trades) + 'টি · নেট: <span class="' + (g.net >= 0 ? 'up' : 'down') + '">' +
    (g.net >= 0 ? '+' : '−') + '$' + bn(Math.abs(g.net).toFixed(2)) + '</span>' +
    (g.limit ? ' · loss limit: $' + bn(g.limit.toFixed(2)) : ' · <span style="color:#ffb020">loss limit সেট করা নেই — উপরে সেট করো</span>') +
    (g.consecLosses ? ' · পরপর হার: ' + bn(g.consecLosses) + 'টা' : '');
  let msg = '', cls = '';
  if (g.limitHit) { msg = 'আজকের loss limit শেষ — আজ আর ট্রেড নয়। কাল নতুন করে শুরু করো।'; cls = 'red'; }
  else if (g.warn3) { msg = 'পরপর ৩টা হার — বিরতি নাও। স্টেক বাড়িও না, মাথা ঠান্ডা করে পরে দেখো।'; cls = 'amber'; }
  warn.className = 'lg-warn' + (msg ? ' show ' + cls : '');
  warn.textContent = msg;
  if (announce && msg) {
    $('alertText').textContent = msg;
    $('alertBanner').classList.add('show');
    beep();
    if (voiceOn) speakText(g.limitHit ? 'আজকের লস লিমিট শেষ। আজ আর ট্রেড নয়।' : 'পরপর তিনটা হার। বিরতি নাও।');
  }
}

/* ---- 6. Best time: London + New York overlap (approx 19:00-23:00 Dhaka) ---- */
let overlapAlertOn = true, prevOverlap = null, lastOverlapKey = '';
try { overlapAlertOn = localStorage.getItem('tradepulse_overlap_alert') !== 'off'; } catch (e) {}
function sessionStatus(mins) {
  const S = [
    { n: 'সিডনি', from: 3 * 60, to: 12 * 60 },
    { n: 'টোকিও', from: 6 * 60, to: 15 * 60 },
    { n: 'লন্ডন', from: 14 * 60, to: 23 * 60 },
    { n: 'নিউইয়র্ক', from: 19 * 60, to: 28 * 60 } // wraps past midnight
  ];
  const open = S.filter(s => {
    const m = mins < s.from && s.to > 1440 ? mins + 1440 : mins;
    return m >= s.from && m < s.to;
  }).map(s => s.n);
  const overlap = mins >= 19 * 60 && mins < 23 * 60;
  return {
    open, overlap,
    minsToOverlap: overlap ? 0 : (19 * 60 - mins + 1440) % 1440,
    minsToOverlapEnd: overlap ? 23 * 60 - mins : null
  };
}
function toggleOverlapAlert() {
  overlapAlertOn = !overlapAlertOn;
  try { localStorage.setItem('tradepulse_overlap_alert', overlapAlertOn ? 'on' : 'off'); } catch (e) {}
  const b = $('overlapAlertBtn');
  if (b) b.innerHTML = tpIcon(overlapAlertOn ? 'bell' : 'bell-off') + (overlapAlertOn ? ' Overlap অ্যালার্ট: চালু' : ' Overlap অ্যালার্ট: বন্ধ');
}
function renderOverlap() {
  const el = $('overlapInfo');
  if (!el) return;
  const st = sessionStatus(dhakaWeekdayMinutes() % 1440);
  const key = (st.overlap ? 'O' : 'W') + (st.overlap ? st.minsToOverlapEnd : st.minsToOverlap);
  if (prevOverlap === false && st.overlap && overlapAlertOn) {
    $('alertText').textContent = 'সেরা সময় শুরু — London+New York overlap (সন্ধ্যা ~৭টা–রাত ~১১টা, ঢাকা)। এখন volatility সবচেয়ে বেশি।';
    $('alertBanner').classList.add('show');
    beep();
    if (voiceOn) speakText('সেরা ট্রেডিং সময় শুরু হয়েছে।');
  }
  prevOverlap = st.overlap;
  if (key === lastOverlapKey) return;
  lastOverlapKey = key;
  el.innerHTML = st.overlap
    ? '<span class="fire">সেরা সময় চলছে</span> — London+New York overlap, শেষ হতে বাকি ~' + formatSwitchCountdown(st.minsToOverlapEnd) + ' (রাত ~১১টা, ঢাকা)'
    : 'সেরা সময় (London+New York overlap সন্ধ্যা ~৭টা–রাত ~১১টা) শুরু হতে বাকি ~' + formatSwitchCountdown(st.minsToOverlap) +
      (st.open.length ? ' · এখন খোলা: ' + st.open.join(', ') : ' · এখন কোনো বড় সেশন খোলা নেই');
}

/* ================= Six more features (2026-12-14) =================
   1 signal history chart · 2 pair comparison · 3 pattern picture
   4 daily summary · 5 copy signal · 6 theme switcher.
   Honest states everywhere: no data = say so, never invent. */
function tpBn(n) { return String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]); }
function tpDhakaHour(ts) {
  return (+new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', hour12: false }).format(new Date(ts))) % 24;
}

/* ---- 1. Signal history chart: last 24h, per Dhaka hour ---- */
function signalHistory24h(h, now) {
  const buckets = [];
  for (let age = 23; age >= 0; age--) {
    buckets.push({ hour: tpDhakaHour(now - age * 3600000), win: 0, loss: 0, unverified: 0, pending: 0, total: 0 });
  }
  (h || []).forEach(e => {
    const ageMs = now - e.t;
    if (ageMs < 0 || ageMs >= 24 * 3600000) return;
    const b = buckets[23 - Math.floor(ageMs / 3600000)];
    b.total++;
    if (e.outcome === 'WIN') b.win++;
    else if (e.outcome === 'LOSS') b.loss++;
    else if (e.outcome === 'UNVERIFIED') b.unverified++;
    else b.pending++;
  });
  return { buckets, total: buckets.reduce((a, b) => a + b.total, 0) };
}
function renderSignalChart() {
  const el = $('sigChart');
  if (!el) return;
  const { buckets, total } = signalHistory24h(loadHistory(), Date.now());
  if (!total) {
    el.innerHTML = '<div class="note" style="margin-top:12px">'+tpIcon('chart')+' <b>গত ২৪ ঘণ্টার সিগন্যাল চার্ট:</b> এখনো যথেষ্ট ডেটা নেই — সিগন্যাল লগ হলেই ঘণ্টা অনুযায়ী WIN/LOSS বার এখানে দেখা যাবে।</div>';
    return;
  }
  const max = Math.max(1, ...buckets.map(b => b.total));
  const W = 720, H = 150, bw = W / 24;
  let bars = '';
  buckets.forEach((b, i) => {
    let y = H - 22;
    const seg = (n, color) => {
      if (!n) return;
      const hgt = Math.max(3, (n / max) * (H - 44));
      y -= hgt;
      bars += `<rect x="${(i * bw + 3).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${hgt.toFixed(1)}" rx="3" fill="${color}"><title>${tpBn(b.hour)}:০০ — মোট ${tpBn(b.total)} · WIN ${tpBn(b.win)} · LOSS ${tpBn(b.loss)} · যাচাই হয়নি ${tpBn(b.unverified)} · অপেক্ষা ${tpBn(b.pending)}</title></rect>`;
    };
    seg(b.win, '#00d68f'); seg(b.loss, '#ff4565'); seg(b.unverified, '#ffb020'); seg(b.pending, '#6b7a9c');
    if (i % 3 === 0) bars += `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".65">${tpBn(b.hour)}</text>`;
  });
  el.innerHTML = `<div class="tp-panel-title">${tpIcon('chart')} গত ২৪ ঘণ্টার সিগন্যাল চার্ট <small>— কোন ঘণ্টায় কয়টা সিগন্যাল, কয়টা মিলেছে (ঢাকা সময়)</small></div>
    <svg class="sig-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="গত ২৪ ঘণ্টার সিগন্যাল চার্ট">${bars}</svg>
    <div class="chart-legend"><span><i style="background:#00d68f"></i>WIN</span><span><i style="background:#ff4565"></i>LOSS</span><span><i style="background:#ffb020"></i>যাচাই হয়নি</span><span><i style="background:#6b7a9c"></i>অপেক্ষা</span><span style="margin-left:auto">মোট ${tpBn(total)}টি সিগন্যাল</span></div>`;
}

/* ---- 2. Pair comparison: two pairs side by side ---- */
let lastScanRows = [];
function compareVerdict(a, b) {
  if (!a || !b) return { winner: null, reason: 'দুটো পেয়ারেই লাইভ ডেটা লাগবে — স্ক্যান শেষ হলে আবার দেখো।' };
  const diff = a.q - b.q;
  if (Math.abs(diff) <= 5) return { winner: 'close', reason: 'দুটোই কাছাকাছি — স্কোরের পার্থক্য মাত্র ' + tpBn(Math.abs(diff)) + ', যেকোনো একটা বেছে সাবধানে দেখো।' };
  const w = diff > 0 ? a : b;
  return { winner: diff > 0 ? 'a' : 'b', reason: w.pair + ' ভালো — কোয়ালিটি স্কোর ' + tpBn(w.q) + ', অন্যটার চেয়ে ' + tpBn(Math.abs(diff)) + ' বেশি।' };
}
function pairRecentWinRate(pair) {
  const rel = loadHistory().filter(e => e.pair === pair && (e.outcome === 'WIN' || e.outcome === 'LOSS'));
  if (!rel.length) return null;
  return { pct: Math.round(rel.filter(e => e.outcome === 'WIN').length / rel.length * 100), tot: rel.length };
}
function fillCompareSelects() {
  ['cmpA', 'cmpB'].forEach((id, idx) => {
    const sel = $(id);
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML = lastScanRows.map(r => `<option value="${r.pair}">${r.pair}</option>`).join('');
    if (prev && lastScanRows.some(r => r.pair === prev)) sel.value = prev;
    else if (lastScanRows[idx]) sel.value = lastScanRows[idx].pair;
  });
}
function renderCompare() {
  const el = $('cmpResult');
  if (!el) return;
  if (lastScanRows.length < 2) {
    el.innerHTML = '<div class="note">⚖️ এখনো তুলনা করার মতো লাইভ ডেটা নেই — স্ক্যান শেষ হলে (BTC/ETH, আর OTC key থাকলে OTC পেয়ার) এখানে দুটো পেয়ার পাশাপাশি দেখা যাবে।</div>';
    return;
  }
  fillCompareSelects();
  const a = lastScanRows.find(r => r.pair === $('cmpA').value) || lastScanRows[0];
  const b = lastScanRows.find(r => r.pair === $('cmpB').value) || lastScanRows[1];
  const v = compareVerdict(a, b);
  const card = (r, side) => {
    const wr = pairRecentWinRate(r.pair);
    return `<div class="cmp-card ${v.winner === side ? 'winner' : ''}">
      <div class="cmp-pair">${r.pair} ${v.winner === side ? '<span class="cmp-best">⭐ ভালো</span>' : ''}</div>
      <div class="cmp-dir ${r.up ? 'up' : 'down'}">${r.up ? '▲ UP · CALL' : '▼ DOWN · PUT'}</div>
      <div class="cmp-row"><span>কোয়ালিটি স্কোর</span><b>${tpBn(r.q)}/১০০</b></div>
      <div class="cmp-row"><span>Expiry পরামর্শ</span><b>${tpBn(r.exp)} মিনিট</b></div>
      <div class="cmp-row"><span>সাম্প্রতিক উইন রেট</span><b>${wr ? tpBn(wr.pct) + '% (' + tpBn(wr.tot) + 'টি যাচাই)' : 'ডেটা নেই'}</b></div>
      <div class="cmp-row"><span>উৎস</span><b>${r.src}</b></div></div>`;
  };
  el.innerHTML = `<div class="cmp-grid">${card(a, 'a')}${card(b, 'b')}</div>
    <div class="cmp-verdict">⚖️ ${v.reason} <small>স্কোর বেশি মানেই গ্যারান্টি না — সিগন্যালের আলো আর নিউজ দেখে সিদ্ধান্ত নাও।</small></div>`;
}

/* ---- 3. Candle pattern with picture (inline SVG illustration) ---- */
const PATTERN_ART = {
  'Doji': [[30, 18, 30, 62, 38, 42, 'n']],
  'Bullish Engulfing': [[22, 22, 22, 52, 26, 48, 'd'], [52, 14, 52, 58, 52, 18, 'u']],
  'Bearish Engulfing': [[22, 22, 22, 52, 48, 26, 'u'], [52, 14, 52, 58, 18, 52, 'd']],
  'Hammer': [[38, 12, 38, 66, 14, 30, 'u']],
  'Shooting Star': [[38, 8, 38, 62, 46, 60, 'd']],
  'Morning Star': [[14, 12, 14, 44, 16, 40, 'd'], [38, 40, 38, 58, 46, 50, 'n'], [62, 16, 62, 56, 52, 20, 'u']],
  'Evening Star': [[14, 30, 14, 62, 58, 34, 'u'], [38, 16, 38, 34, 20, 28, 'n'], [62, 18, 62, 58, 22, 54, 'd']],
  'Three White Soldiers': [[14, 34, 14, 64, 60, 38, 'u'], [38, 24, 38, 54, 50, 28, 'u'], [62, 14, 62, 44, 40, 18, 'u']],
  'Three Black Crows': [[14, 10, 14, 40, 14, 36, 'd'], [38, 20, 38, 50, 24, 46, 'd'], [62, 30, 62, 60, 34, 56, 'd']],
  'Bearish Harami': [[22, 12, 22, 60, 56, 16, 'u'], [52, 26, 52, 46, 30, 42, 'd']],
  'Bullish Harami': [[22, 12, 22, 60, 16, 56, 'd'], [52, 26, 52, 46, 42, 30, 'u']],
  'Piercing Line': [[22, 16, 22, 56, 20, 52, 'd'], [52, 20, 52, 62, 58, 32, 'u']],
  'Dark Cloud Cover': [[22, 20, 22, 60, 56, 24, 'u'], [52, 14, 52, 56, 18, 44, 'd']],
  'Bullish Marubozu': [[38, 12, 38, 64, 62, 14, 'u']],
  'Bearish Marubozu': [[38, 12, 38, 64, 14, 62, 'd']],
  'Inverted Hammer': [[38, 10, 38, 62, 58, 48, 'u']],
  'Hanging Man': [[38, 14, 38, 68, 16, 28, 'd']],
  'Tweezer Top': [[22, 14, 22, 58, 52, 18, 'u'], [52, 14, 52, 60, 20, 54, 'd']],
  'Tweezer Bottom': [[22, 18, 22, 62, 24, 58, 'd'], [52, 16, 52, 62, 56, 22, 'u']],
  'Spinning Top': [[38, 10, 38, 66, 34, 44, 'n']]
};
function patternSvg(name) {
  const candles = PATTERN_ART[name];
  if (!candles) return '';
  const col = t => t === 'u' ? '#00d68f' : t === 'd' ? '#ff4565' : '#ffb020';
  const parts = candles.map(([x, hi, , lo, open, close, t]) => {
    const top = Math.min(open, close), hgt = Math.max(3, Math.abs(close - open));
    return `<line x1="${x}" y1="${hi}" x2="${x}" y2="${lo}" stroke="${col(t)}" stroke-width="2.5" stroke-linecap="round"/>` +
      `<rect x="${x - 8}" y="${top}" width="16" height="${hgt}" rx="2.5" fill="${col(t)}"/>`;
  }).join('');
  return `<svg class="pattern-svg" viewBox="0 0 80 76" role="img" aria-label="${name} প্যাটার্নের ছবি">${parts}</svg>`;
}
function renderPatternCard(pat) {
  const el = $('patternCard');
  if (!el) return;
  if (!pat) {
    el.innerHTML = '<div class="pattern-empty">'+tpIcon('candle')+' এখন স্পষ্ট প্যাটার্ন নেই — প্যাটার্ন এলে ছবিসহ এখানে দেখা যাবে।</div>';
    return;
  }
  const bias = pat.dir === 'CALL' ? '<span class="up">ঝোঁক: উপরে ▲ CALL</span>'
    : pat.dir === 'PUT' ? '<span class="down">ঝোঁক: নিচে ▼ PUT</span>' : '<span style="color:var(--gold)">ঝোঁক: অনিশ্চিত — অপেক্ষা</span>';
  el.innerHTML = `<div class="pattern-art">${patternSvg(pat.name)}</div>
    <div class="pattern-info"><div class="pattern-name">${pat.name} <small>(${pat.bn})</small></div>
    <div class="pattern-meaning">${pat.hint}। ${bias}</div>
    <div class="note">ছবিটা প্যাটার্নের আকৃতি বোঝার জন্য — একটা প্যাটার্ন মানেই নিশ্চিত দিক না, স্কোরের সঙ্গে মিলিয়ে দেখো।</div></div>`;
}

/* ---- 4. Daily summary (today, Dhaka date, from journal) ---- */
function dailySummary(journal, todayStr) {
  const today = (journal || []).filter(x => dhakaDateStr(x.t) === todayStr);
  const wins = today.filter(x => x.res === 'WIN').length;
  const net = today.reduce((a, x) => a + (x.res === 'WIN' ? x.amt * 0.8 : -x.amt), 0);
  const byPair = {};
  today.forEach(x => {
    const p = byPair[x.pair] || (byPair[x.pair] = { pair: x.pair, trades: 0, wins: 0, net: 0 });
    p.trades++; if (x.res === 'WIN') p.wins++;
    p.net += x.res === 'WIN' ? x.amt * 0.8 : -x.amt;
  });
  const best = Object.values(byPair).sort((a, b) => b.net - a.net || b.wins - a.wins)[0] || null;
  return { trades: today.length, wins, losses: today.length - wins, net: Math.round(net * 100) / 100, bestPair: best };
}
function renderDailySummary() {
  const el = $('dailySummary');
  if (!el) return;
  const s = dailySummary(loadJournal(), dhakaDateStr(Date.now()));
  if (!s.trades) {
    el.innerHTML = '<div class="note">'+tpIcon('calendar')+' <b>আজকের সারাংশ:</b> আজ এখনো কোনো ট্রেড জার্নালে লেখা হয়নি — ট্রেড যোগ করলেই এখানে দিনের হিসাব দেখা যাবে।</div>';
    return;
  }
  el.innerHTML = `<div class="tp-panel-title">${tpIcon('calendar')} আজকের সারাংশ <small>— আজকের ট্রেড, জয়-হার আর লাভ/ক্ষতি এক নজরে (ঢাকা তারিখ)</small></div>
    <div class="daily-grid">
      <div class="acc-cell"><div class="v">${tpBn(s.trades)}</div><div class="k">আজকের ট্রেড</div></div>
      <div class="acc-cell"><div class="v up">${tpBn(s.wins)}</div><div class="k">জিতেছো (WIN)</div></div>
      <div class="acc-cell"><div class="v down">${tpBn(s.losses)}</div><div class="k">হেরেছো (LOSS)</div></div>
      <div class="acc-cell"><div class="v ${s.net >= 0 ? 'up' : 'down'}">${s.net >= 0 ? '+' : '−'}$${tpBn(Math.abs(s.net).toFixed(2))}</div><div class="k">নেট লাভ/ক্ষতি<br>(৮০% পেআউট ধরে)</div></div>
      <div class="acc-cell"><div class="v" style="font-size:20px">${s.bestPair ? s.bestPair.pair : '—'}</div><div class="k">আজকের সেরা পেয়ার${s.bestPair ? '<br>' + tpBn(s.bestPair.wins) + '/' + tpBn(s.bestPair.trades) + ' WIN' : ''}</div></div>
    </div>`;
}

/* ---- 5. Copy signal button ---- */
let currentSignal = null;
function signalCopyText(s) {
  if (!s) return '';
  const best = s.bestMarket
    ? marketDisplayName({ pair: s.bestMarket, type: s.bestType || null })
    : marketDisplayName({ pair: s.pair, type: s.type || marketTypeOf(s.pair, null, null) });
  return 'TradePulse সিগন্যাল\n' +
    'ভালো মার্কেট: ' + best + '\n' +
    'পেয়ার: ' + s.pair + '\n' +
    'দিক: ' + (s.dir === 'CALL' ? 'UP ▲ CALL (BUY)' : 'DOWN ▼ PUT (SELL)') + '\n' +
    'Expiry: ' + s.exp + ' মিনিট\n' +
    'কোয়ালিটি স্কোর: ' + s.q + '/100\n' +
    'সময়: ' + s.timeStr + ' (ঢাকা)\n' +
    'নোট: এটা দিকের ধারণা, গ্যারান্টি না।';
}
function renderCopyBtn() {
  const b = $('copySignalBtn');
  if (!b) return;
  b.disabled = !currentSignal;
  b.innerHTML = tpIcon('clipboard') + (currentSignal ? ' সিগন্যাল কপি করো' : ' সিগন্যাল এলে কপি করা যাবে');
}
function copySignal() {
  const b = $('copySignalBtn');
  if (!currentSignal) return;
  const text = signalCopyText(currentSignal);
  const done = ok => {
    if (!b) return;
    b.textContent = ok ? 'কপি হয়েছে' : 'কপি হয়নি — আবার চেষ্টা করো';
    setTimeout(renderCopyBtn, 2200);
  };
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove(); done(!!ok);
    } catch (e) { done(false); }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => done(true)).catch(fallback);
  } else fallback();
}

/* ---- 6. Theme switcher: dark (premium) / light, persisted ---- */
function validTheme(t) { return t === 'light' ? 'light' : 'dark'; }
function nextTheme(t) { return validTheme(t) === 'light' ? 'dark' : 'light'; }
let tpTheme = 'dark';
try { tpTheme = validTheme(localStorage.getItem('tradepulse_theme')); } catch (e) {}
function applyTheme(t) {
  tpTheme = validTheme(t);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = tpTheme;
  }
  const b = typeof document !== 'undefined' ? $('themeBtn') : null;
  if (b) b.textContent = tpTheme === 'light' ? 'ডার্ক থিম' : 'লাইট থিম';
  return tpTheme;
}
function toggleTheme() {
  const t = nextTheme(tpTheme);
  try { localStorage.setItem('tradepulse_theme', t); } catch (e) {}
  applyTheme(t);
}
function initTheme() { applyTheme(tpTheme); renderCopyBtn(); }

/* ---- 7. Bottom tab sections (হোম / স্ক্যানার / রিপোর্ট / আমার ট্রেড / আরও) ----
   Switching only shows/hides pages — signal engine, alerts and voice keep
   running on every tab; the alert banner lives outside the tab pages. */
const TP_TABS = ['home', 'scan', 'report', 'trades', 'more'];
function validTab(t) { return TP_TABS.indexOf(t) >= 0 ? t : 'home'; }
function tabFromHash(hash) {
  const h = String(hash || '').replace(/^#/, '');
  return TP_TABS.indexOf(h) >= 0 ? h : null;
}
let currentTab = 'home';
function switchTab(name, push) {
  currentTab = validTab(name);
  if (typeof document !== 'undefined') {
    TP_TABS.forEach(t => {
      const page = $('tab-' + t);
      if (page) page.classList.toggle('active', t === currentTab);
    });
    const nav = $('bottomNav');
    if (nav) nav.querySelectorAll('button[data-tab]').forEach(b =>
      b.classList.toggle('active', b.getAttribute('data-tab') === currentTab));
    if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, 0);
  }
  try { localStorage.setItem('tradepulse_tab', currentTab); } catch (e) {}
  if (push !== false && typeof location !== 'undefined' && location.hash !== '#' + currentTab) {
    try { history.replaceState(null, '', '#' + currentTab); } catch (e) { location.hash = currentTab; }
  }
  if (currentTab === 'trades') prefillTradeForm();
  return currentTab;
}
function initTabs() {
  let start = tabFromHash(typeof location !== 'undefined' ? location.hash : '');
  if (!start) { try { start = validTab(localStorage.getItem('tradepulse_tab')); } catch (e) { start = 'home'; } }
  switchTab(start, false);
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('hashchange', () => {
      const t = tabFromHash(location.hash);
      if (t && t !== currentTab) switchTab(t, false);
    });
  }
  renderMyTrades();
}

/* ---- 8. আমার ট্রেড (My Trades) — same journal storage, richer summary ----
   Entries: {t, pair, dir, exp, amt, res, mkt?} in tradepulse_journal,
   newest first. Daily summary + loss guard read the same data.
   Net uses the stated 80% payout assumption (WIN +80%, LOSS -100%). */
function myTradesSummary(journal, todayStr) {
  const j = journal || [];
  const netOf = x => x.res === 'WIN' ? x.amt * 0.8 : -x.amt;
  const agg = list => {
    const wins = list.filter(x => x.res === 'WIN').length;
    return {
      trades: list.length, wins, losses: list.length - wins,
      winRate: list.length ? Math.round((wins / list.length) * 100) : null,
      net: Math.round(list.reduce((a, x) => a + netOf(x), 0) * 100) / 100
    };
  };
  const byPair = {};
  j.forEach(x => {
    const p = byPair[x.pair] || (byPair[x.pair] = { pair: x.pair, trades: 0, wins: 0, net: 0 });
    p.trades++; if (x.res === 'WIN') p.wins++;
    p.net = Math.round((p.net + netOf(x)) * 100) / 100;
  });
  const bestMarket = Object.values(byPair)
    .sort((a, b) => b.wins - a.wins || b.net - a.net || b.trades - a.trades)[0] || null;
  return {
    today: agg(j.filter(x => dhakaDateStr(x.t) === todayStr)),
    overall: agg(j),
    bestMarket
  };
}
function renderMyTrades() {
  const el = typeof document !== 'undefined' ? $('mtSummary') : null;
  if (!el) return;
  const s = myTradesSummary(loadJournal(), dhakaDateStr(Date.now()));
  if (!s.overall.trades) {
    el.innerHTML = '<div class="note">'+tpIcon('journal')+' এখনো কোনো ট্রেড লেখা হয়নি — নিচে অ্যামাউন্ট বসিয়ে WIN বা LOSS বাটনে ট্যাপ করলেই প্রথম ট্রেড সেভ হবে।</div>';
    return;
  }
  const money = n => (n >= 0 ? '+' : '−') + '$' + tpBn(Math.abs(n).toFixed(2));
  el.innerHTML = `<div class="daily-grid">
      <div class="acc-cell"><div class="v">${tpBn(s.today.trades)}</div><div class="k">আজকের ট্রেড<br>${tpBn(s.today.wins)} WIN · ${tpBn(s.today.losses)} LOSS</div></div>
      <div class="acc-cell"><div class="v ${s.today.net >= 0 ? 'up' : 'down'}">${money(s.today.net)}</div><div class="k">আজকের নেট<br>(৮০% পেআউট ধরে)</div></div>
      <div class="acc-cell"><div class="v">${s.overall.winRate == null ? '—' : tpBn(s.overall.winRate) + '%'}</div><div class="k">মোট উইন রেট<br>${tpBn(s.overall.trades)} ট্রেডে ${tpBn(s.overall.wins)} WIN</div></div>
      <div class="acc-cell"><div class="v" style="font-size:20px">${s.bestMarket ? s.bestMarket.pair : '—'}</div><div class="k">সেরা মার্কেট (জয়ে)${s.bestMarket ? '<br>' + tpBn(s.bestMarket.wins) + '/' + tpBn(s.bestMarket.trades) + ' WIN' : ''}</div></div>
    </div>`;
}
let lastPrefillPair = '';
function prefillTradeForm() {
  if (typeof document === 'undefined') return;
  const pairEl = $('jPair'); if (!pairEl) return;
  let src = null;
  if (typeof currentBestMarket !== 'undefined' && currentBestMarket && currentBestMarket.market) src = currentBestMarket.market;
  else if (typeof currentSignal !== 'undefined' && currentSignal) src = currentSignal;
  else if (typeof activeOtc !== 'undefined' && activeOtc >= 0 && typeof OTC_PAIRS !== 'undefined')
    src = { pair: OTC_PAIRS[activeOtc].label, type: 'OTC' };
  else if (typeof active !== 'undefined' && active >= 0 && typeof PAIRS !== 'undefined')
    src = { pair: PAIRS[active].sym, type: marketTypeOf(PAIRS[active].sym, null, PAIRS[active].engine === 'binance' ? 'bin' : null) };
  if (!src || !src.pair) return;
  // don't overwrite a name Master typed himself
  if (!pairEl.value || pairEl.value === lastPrefillPair) {
    pairEl.value = src.pair;
    lastPrefillPair = src.pair;
  }
  if (src.dir && $('jDir')) $('jDir').value = src.dir;
  if (src.exp && $('jExp')) $('jExp').value = String(src.exp);
  if ($('jMkt')) $('jMkt').value = src.type === 'OTC' ? 'OTC' : (src.type === 'Real Market' ? 'Real Market' : '');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign(module.exports || {}, {
    accuracyReport, pickTopSignals, voiceText, lossGuardState, sessionStatus, dhakaDateStr,
    signalHistory24h, compareVerdict, dailySummary, signalCopyText, validTheme, nextTheme, patternSvg,
    marketTypeOf, marketDisplayName, bestMarketPick, announceMarket,
    validTab, tabFromHash, myTradesSummary
  });
}

