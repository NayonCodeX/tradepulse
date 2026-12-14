/* TradePulse advanced features: OTCharts key state, top-3 scanner,
   Bengali voice alert, loss guard, London+NY overlap alert.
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
  if (!otcKey) { el.className = 'state-pill bad'; el.textContent = '🔴 key নেই — OTC লাইভ ডেটা বন্ধ (সিগন্যাল অনুমানভিত্তিক)'; }
  else if (!otcChecked) { el.className = 'state-pill warn'; el.textContent = '🟡 key আছে — যাচাই হচ্ছে…'; }
  else if (otcLive) { el.className = 'state-pill ok'; el.textContent = '🟢 key আছে — OTC লাইভ ডেটা চালু'; }
  else { el.className = 'state-pill warn'; el.textContent = '🟠 key আছে কিন্তু ডেটা আসছে না — key/ইন্টারনেট চেক করো'; }
}

/* ---- 3. All-pair scanner: only the top 3 that truly qualify ---- */
function pickTopSignals(rows, threshold, newsMin) {
  if (newsMin != null && Math.abs(newsMin) <= 5) return { top: [], blocked: 'news' };
  const ok = rows.filter(r => r.q >= threshold && !r.choppy && !r.breakoutBlock);
  ok.sort((a, b) => b.q - a.q);
  return { top: ok.slice(0, 3), blocked: null };
}
function renderScanTop(rows) {
  const el = $('scanTop');
  if (!el) return;
  const { top, blocked } = pickTopSignals(rows, qualityThreshold, newsProximity());
  if (!top.length) {
    el.innerHTML = '<div class="scan-empty">' + (blocked === 'news'
      ? '📰 বড় নিউজ কাছাকাছি — এখন ভালো সিগন্যাল নেই, অপেক্ষা করো।'
      : '⏸ এখন ভালো সিগন্যাল নেই — অপেক্ষা করো। স্কোর ' + qualityThreshold + '+ হলেই এখানে জ্বলবে।') + '</div>';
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
}

/* ---- 4. Bengali voice alert (optional, page must stay open) ---- */
let voiceOn = false;
try { voiceOn = localStorage.getItem('tradepulse_voice') === 'on'; } catch (e) {}
function voiceText(label, dir, exp) {
  const pair = String(label).replace(' (OTC)', ' OTC').replace('/', ' ');
  const words = { 1: 'এক', 2: 'দুই', 3: 'তিন', 4: 'চার', 5: 'পাঁচ' };
  return pair + ', ' + (dir === 'CALL' ? 'UP' : 'DOWN') + ', ' + (words[exp] || exp) + ' মিনিট expiry';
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
function speakSignal(label, dir, exp) {
  if (!voiceOn) return;
  speakText(voiceText(label, dir, exp));
}
function toggleVoice() {
  voiceOn = !voiceOn;
  try { localStorage.setItem('tradepulse_voice', voiceOn ? 'on' : 'off'); } catch (e) {}
  const b = $('voiceBtn');
  if (b) b.textContent = voiceOn ? '🔊 ভয়েস অ্যালার্ট: চালু' : '🔊 ভয়েস অ্যালার্ট: বন্ধ';
  if (voiceOn && !speakText('ভয়েস অ্যালার্ট চালু হয়েছে')) {
    if (b) b.textContent = '🔊 ভয়েস এই ব্রাউজারে নেই';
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
  if (g.limitHit) { msg = '🛑 আজকের loss limit শেষ — আজ আর ট্রেড নয়। কাল নতুন করে শুরু করো।'; cls = 'red'; }
  else if (g.warn3) { msg = '⚠️ পরপর ৩টা হার — বিরতি নাও। স্টেক বাড়িও না, মাথা ঠান্ডা করে পরে দেখো।'; cls = 'amber'; }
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
  if (b) b.textContent = overlapAlertOn ? '🔔 Overlap অ্যালার্ট: চালু' : '🔔 Overlap অ্যালার্ট: বন্ধ';
}
function renderOverlap() {
  const el = $('overlapInfo');
  if (!el) return;
  const st = sessionStatus(dhakaWeekdayMinutes() % 1440);
  const key = (st.overlap ? 'O' : 'W') + (st.overlap ? st.minsToOverlapEnd : st.minsToOverlap);
  if (prevOverlap === false && st.overlap && overlapAlertOn) {
    $('alertText').textContent = '🔥 সেরা সময় শুরু — London+New York overlap (সন্ধ্যা ~৭টা–রাত ~১১টা, ঢাকা)। এখন volatility সবচেয়ে বেশি।';
    $('alertBanner').classList.add('show');
    beep();
    if (voiceOn) speakText('সেরা ট্রেডিং সময় শুরু হয়েছে।');
  }
  prevOverlap = st.overlap;
  if (key === lastOverlapKey) return;
  lastOverlapKey = key;
  el.innerHTML = st.overlap
    ? '🔥 <span class="fire">সেরা সময় চলছে</span> — London+New York overlap, শেষ হতে বাকি ~' + formatSwitchCountdown(st.minsToOverlapEnd) + ' (রাত ~১১টা, ঢাকা)'
    : '🔥 সেরা সময় (London+New York overlap সন্ধ্যা ~৭টা–রাত ~১১টা) শুরু হতে বাকি ~' + formatSwitchCountdown(st.minsToOverlap) +
      (st.open.length ? ' · এখন খোলা: ' + st.open.join(', ') : ' · এখন কোনো বড় সেশন খোলা নেই');
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign(module.exports || {}, {
    accuracyReport, pickTopSignals, voiceText, lossGuardState, sessionStatus, dhakaDateStr
  });
}

