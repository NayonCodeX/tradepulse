"use strict";
/* TradePulse v22 Floating Bot button — draggable neon badge.
   Single tap: real scan via the app's own bot scanner (bot.js -> scanAll),
   then UP (CALL) / DOWN (PUT) result card. Double tap: settings.
   v22: auto label pill beside the button always shows the best market
   now (pair, UP/DOWN, expiry minutes, score) and updates itself after
   every auto scan; a new best market auto-opens the result card once.
   Drag: move anywhere, position saved. Signal only — NO auto-trading,
   NO Quotex login, NO random direction, NO guarantee. If no pair qualifies
   the card honestly says অপেক্ষা. Quotex only, expiry-based. */
(function () {
  function clampPos(x, y, w, h, vw, vh) {
    return {
      x: Math.max(6, Math.min(x, Math.max(6, vw - w - 6))),
      y: Math.max(6, Math.min(y, Math.max(6, vh - h - 6)))
    };
  }
  function isDrag(dx, dy) { return Math.hypot(dx, dy) > 8; }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { clampPos: clampPos, isDrag: isDrag };
  }
  if (typeof document === 'undefined') return;

  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pref(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function setPref(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function dhakaClock() {
    try { return new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour12: false }); }
    catch (e) { return new Date().toLocaleTimeString('en-GB', { hour12: false }); }
  }

  var css = [
    '#tpFloatBtn{position:fixed;z-index:120;width:62px;height:62px;border-radius:50%;border:2px solid rgba(56,189,248,.85);',
    'background:radial-gradient(circle at 32% 28%,#164e7e,#0a1830 70%);color:#e0f2fe;font-size:27px;line-height:1;',
    'box-shadow:0 8px 26px rgba(2,8,23,.55),0 0 18px rgba(56,189,248,.45);cursor:grab;touch-action:none;',
    'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;-webkit-tap-highlight-color:transparent}',
    '#tpFloatBtn .tp-ic{width:28px;height:28px;color:#bae6fd}',
    '#tpFloatLabel .tp-ic{width:17px;height:17px;vertical-align:-3px;color:#38bdf8}',
    '#tpFloatBtn small{font-size:8.5px;font-weight:900;letter-spacing:.6px;color:#7dd3fc}',
    '#tpFloatBtn:active{cursor:grabbing}',
    '#tpFloatBtn.pulse{animation:tpFloatPulse 1.6s ease-in-out infinite}',
    '@keyframes tpFloatPulse{0%,100%{box-shadow:0 8px 26px rgba(2,8,23,.55),0 0 12px rgba(56,189,248,.35)}50%{box-shadow:0 8px 26px rgba(2,8,23,.55),0 0 28px rgba(56,189,248,.8)}}',
    '#tpFloatBtn.buy{border-color:rgba(0,214,143,.9);box-shadow:0 8px 26px rgba(2,8,23,.55),0 0 26px rgba(0,214,143,.75)}',
    '#tpFloatBtn.sell{border-color:rgba(255,69,101,.9);box-shadow:0 8px 26px rgba(2,8,23,.55),0 0 26px rgba(255,69,101,.75)}',
    '#tpFloatBtn.scanning{border-color:rgba(255,176,32,.9)}',
    '#tpFloatCard{position:fixed;z-index:121;width:min(322px,calc(100vw - 24px));border-radius:20px;padding:16px;',
    'background:linear-gradient(160deg,rgba(13,25,48,.97),rgba(8,14,28,.97));color:#e8f1ff;border:1.5px solid rgba(56,189,248,.5);',
    'box-shadow:0 18px 44px rgba(2,8,23,.65);backdrop-filter:blur(10px);display:none}',
    '#tpFloatCard.open{display:block}',
    '#tpFloatCard .fc-head{display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:15px}',
    '#tpFloatCard .fc-x{background:transparent;border:1px solid rgba(148,163,184,.45);color:inherit;border-radius:10px;',
    'width:30px;height:30px;cursor:pointer;font-weight:900}',
    '#tpFloatCard .fc-pair{margin-top:10px;font-size:14px;font-weight:800;opacity:.92}',
    '#tpFloatCard .fc-big{font-size:42px;font-weight:900;line-height:1.15;margin:2px 0}',
    '#tpFloatCard .fc-big.up{color:#00d68f;text-shadow:0 0 24px rgba(0,214,143,.6)}',
    '#tpFloatCard .fc-big.down{color:#ff4565;text-shadow:0 0 24px rgba(255,69,101,.6)}',
    '#tpFloatCard .fc-big.wait{color:#ffb020;font-size:30px}',
    '#tpFloatCard .fc-meta{font-size:13px;line-height:1.65;opacity:.88}',
    '#tpFloatCard .fc-note{margin-top:10px;font-size:11.5px;line-height:1.6;opacity:.68}',
    '#tpFloatCard .fc-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;align-items:center}',
    '#tpFloatCard .fc-row button,#tpFloatCard .fc-row select{border-radius:12px;padding:9px 12px;',
    'border:1px solid rgba(148,163,184,.45);background:rgba(15,23,42,.6);color:#e8f1ff;font-weight:800;cursor:pointer}',
    '#tpFloatCard .fc-row .fc-go{border-color:rgba(56,189,248,.7);color:#7dd3fc}',
    '#tpFloatCard label{font-size:13px;font-weight:700;display:flex;gap:6px;align-items:center}',
    '.fc-wave{display:flex;gap:4px;align-items:flex-end;height:34px;margin:14px 0 6px}',
    '.fc-wave i{flex:1;border-radius:4px;background:linear-gradient(180deg,#38bdf8,#2563eb);animation:fcWave .7s ease-in-out infinite alternate}',
    '@keyframes fcWave{from{height:18%}to{height:100%}}',
    '.fc-candle{display:inline-block;width:16px;height:34px;border-radius:4px;vertical-align:-6px;margin-right:8px;position:relative}',
    '.fc-candle.up{background:#00d68f;box-shadow:0 0 16px rgba(0,214,143,.7)}',
    '.fc-candle.down{background:#ff4565;box-shadow:0 0 16px rgba(255,69,101,.7)}',
    '#tpFloatLabel{position:fixed;z-index:120;max-width:min(250px,calc(100vw - 96px));padding:8px 11px;border-radius:14px;',
    'background:linear-gradient(160deg,rgba(13,25,48,.96),rgba(8,14,28,.96));color:#e8f1ff;border:1.5px solid rgba(56,189,248,.55);',
    'box-shadow:0 10px 28px rgba(2,8,23,.55);font-size:12.5px;font-weight:800;line-height:1.45;cursor:pointer;text-align:left;',
    '-webkit-tap-highlight-color:transparent}',
    '#tpFloatLabel .fl-dir.up{color:#00d68f}#tpFloatLabel .fl-dir.down{color:#ff4565}#tpFloatLabel .fl-dir.wait{color:#ffb020}',
    '#tpFloatLabel small{display:block;font-weight:700;opacity:.75;font-size:11px}',
    '#tpFloatCard .fc-top{margin-top:10px;font-size:13px;line-height:1.7}',
    '#tpFloatCard .fc-top b.up{color:#00d68f}#tpFloatCard .fc-top b.down{color:#ff4565}',
    '#tpFloatCard .fc-exp{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}',
    '#tpFloatCard .fc-exp button{border-radius:999px;padding:7px 11px;border:1px solid rgba(148,163,184,.45);',
    'background:rgba(15,23,42,.6);color:#e8f1ff;font-weight:800;cursor:pointer;font-size:12.5px}',
    '#tpFloatCard .fc-exp button.sel{border-color:#38bdf8;color:#7dd3fc;background:rgba(14,60,100,.65)}',
    '#tpFloatCard .fc-verdicts{margin-top:8px;font-size:13px;line-height:1.75}',
    '#tpFloatCard .fc-verdicts .v-up{color:#00d68f;font-weight:900}#tpFloatCard .fc-verdicts .v-down{color:#ff4565;font-weight:900}',
    '#tpFloatCard .fc-verdicts .v-wait{color:#ffb020;font-weight:900}',
    '@media (prefers-reduced-motion:reduce){#tpFloatBtn.pulse,.fc-wave i{animation:none!important}}'
  ].join('');
  var style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  var btn = document.createElement('button');
  btn.id = 'tpFloatBtn';
  btn.type = 'button';
  btn.className = 'pulse';
  btn.setAttribute('aria-label', 'ভাসমান বট বাটন — এক ট্যাপে স্ক্যান, ডাবল ট্যাপে সেটিংস, টেনে সরানো যায়');
  btn.title = 'এক ট্যাপ: স্ক্যান · ডাবল ট্যাপ: সেটিংস · টেনে সরাও';
  btn.innerHTML = '<span aria-hidden="true">'+tpIcon('bot')+'</span><small>BOT</small>';
  document.body.appendChild(btn);

  var card = document.createElement('section');
  card.id = 'tpFloatCard';
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('aria-label', 'ভাসমান বট ফলাফল');
  document.body.appendChild(card);

  var label = document.createElement('button');
  label.id = 'tpFloatLabel';
  label.type = 'button';
  label.setAttribute('aria-live', 'polite');
  label.setAttribute('aria-label', 'এখন সেরা মার্কেট — ট্যাপে বিস্তারিত');
  label.innerHTML = tpIcon('bot')+' <span class="fl-dir wait">স্ক্যান হচ্ছে…</span><small>সেরা মার্কেট নিজে নিজে আসবে</small>';
  document.body.appendChild(label);
  label.addEventListener('click', function () {
    var pick = null;
    try { pick = window.__tpBot && window.__tpBot.getLastPick(); } catch (e) {}
    if (pick) showResult(pick); else runScan();
  });

  /* ---------- Position (draggable, saved) ---------- */
  function place(x, y) {
    var p = clampPos(x, y, btn.offsetWidth || 62, btn.offsetHeight || 62,
                     window.innerWidth, window.innerHeight);
    btn.style.left = p.x + 'px';
    btn.style.top = p.y + 'px';
    btn.style.right = 'auto';
    btn.style.bottom = 'auto';
    placeLabel();
    if (card.classList.contains('open')) placeCard();
    return p;
  }
  function placeLabel() {
    if (!label) return;
    var r = btn.getBoundingClientRect();
    var lw = label.offsetWidth || 180, lh = label.offsetHeight || 52;
    var x = (r.left > window.innerWidth / 2) ? r.left - lw - 10 : r.right + 10;
    x = Math.max(6, Math.min(x, window.innerWidth - lw - 6));
    var y = Math.max(6, Math.min(r.top + r.height / 2 - lh / 2, window.innerHeight - lh - 6));
    label.style.left = x + 'px';
    label.style.top = y + 'px';
  }
  function defaultPos() {
    return { x: window.innerWidth - 78, y: window.innerHeight - 168 };
  }
  function restorePos() {
    var saved = null;
    try { saved = JSON.parse(pref('tradepulse_float_pos', 'null')); } catch (e) {}
    var p = (saved && typeof saved.x === 'number') ? saved : defaultPos();
    place(p.x, p.y);
  }
  function placeCard() {
    var r = btn.getBoundingClientRect();
    var cw = Math.min(322, window.innerWidth - 24);
    var x = clampPos(r.left + r.width / 2 - cw / 2, 0, cw, 10, window.innerWidth, window.innerHeight).x;
    card.style.left = x + 'px';
    var ch = card.offsetHeight || 220;
    var y = r.top - ch - 12;
    if (y < 8) y = Math.min(r.bottom + 12, window.innerHeight - ch - 8);
    card.style.top = Math.max(8, y) + 'px';
  }
  function openCard(html) {
    card.innerHTML = html;
    card.classList.add('open');
    placeCard();
    var x = card.querySelector('.fc-x');
    if (x) x.addEventListener('click', closeCard);
  }
  function closeCard() {
    card.classList.remove('open');
    try {
      var pick = window.__tpBot && window.__tpBot.getLastPick();
      if (pick) dismissedKey = pickKey(pick);
    } catch (e) {}
  }

  /* ---------- Auto best-market label (v22) ---------- */
  var lastShownKey = '', dismissedKey = '';
  function pickKey(pick) { return pick ? pick.pair + '|' + pick.dir + '|' + pick.exp : ''; }
  function updateLabel(pick, scanningNow) {
    if (scanningNow && !pick) {
      label.innerHTML = tpIcon('bot')+' <span class="fl-dir wait">স্ক্যান চলছে…</span><small>সব মার্কেট যাচাই হচ্ছে</small>';
    } else if (!pick) {
      label.innerHTML = tpIcon('bot')+' <span class="fl-dir wait">'+tpIcon('pause')+' এখন ভালো মার্কেট নেই</span><small>অপেক্ষা — অটো স্ক্যান চলছে</small>';
      btn.classList.remove('buy', 'sell');
    } else {
      var up = pick.dir === 'CALL';
      btn.classList.toggle('buy', up);
      btn.classList.toggle('sell', !up);
      label.innerHTML = ''+tpIcon('trophy')+' ' + esc(pick.pair) + (pick.type ? ' (' + esc(pick.type) + ')' : '') +
        ' <span class="fl-dir ' + (up ? 'up' : 'down') + '">' + (up ? '▲ UP' : '▼ DOWN') + '</span>' +
        '<small>Expiry ' + bn(pick.exp) + ' মিনিট · স্কোর ' + bn(pick.q) + '/১০০ · ' + esc(dhakaClock()) + ' ঢাকা</small>';
    }
    placeLabel();
  }
  function onBotUpdate(detail) {
    var pick = detail ? detail.pick : null;
    updateLabel(pick, detail && detail.scanning);
    /* New best market auto-shows itself once (unless Master closed it) */
    var key = pickKey(pick);
    if (pick && key && key !== lastShownKey && key !== dismissedKey && !document.hidden) {
      lastShownKey = key;
      showResult(pick);
    }
    if (!pick) lastShownKey = '';
  }
  window.addEventListener('tp-bot-update', function (e) { onBotUpdate(e.detail); });
  setInterval(function () {
    try {
      if (window.__tpBot) updateLabel(window.__tpBot.getLastPick(), window.__tpBot.isScanning());
    } catch (e) {}
  }, 3000);

  /* ---------- Scan (real analysis via bot.js) ---------- */
  var scanning = false, autoCloseTimer = null;
  function waveHtml() {
    var bars = '';
    for (var i = 0; i < 14; i++) bars += '<i style="animation-delay:' + (i * 60) + 'ms"></i>';
    return '<div class="fc-wave" aria-hidden="true">' + bars + '</div>';
  }
  function showScanning() {
    btn.classList.add('scanning');
    btn.classList.remove('buy', 'sell');
    openCard(
      '<div class="fc-head"><span>বট স্ক্যান চলছে…</span><button type="button" class="fc-x" aria-label="বন্ধ করো"></button></div>' +
      waveHtml() +
      '<div class="fc-meta">সব পেয়ার আসল ডেটা দিয়ে যাচাই হচ্ছে — RSI, MACD, EMA, ট্রেন্ড মিলিয়ে সেরাটা বাছা হবে।</div>' +
      '<div class="fc-note">র‍্যান্ডম সিগন্যাল নয় · গ্যারান্টি না · Quotex-এ লগইন/অটো-ট্রেড নেই</div>'
    );
  }
  function topHtml(pick) {
    var top = [];
    try { top = (window.__tpBot && window.__tpBot.getTop) ? window.__tpBot.getTop() : []; } catch (e) {}
    if (!top || top.length < 2) return '';
    return '<div class="fc-top">'+tpIcon('check')+' এখন ভালো চলছে:<br>' + top.map(function (t, i) {
      return '#' + bn(i + 1) + ' ' + esc(t.pair) + (t.type ? ' (' + esc(t.type) + ')' : '') +
        ' <b class="' + (t.dir === 'CALL' ? 'up' : 'down') + '">' + (t.dir === 'CALL' ? '▲ UP' : '▼ DOWN') + '</b> স্কোর ' + bn(t.q);
    }).join('<br>') + '</div>';
  }
  function expiryHtml(pick) {
    var choice = pref('tradepulse_bot_expiry', 'auto');
    var chips = ['auto', '1', '2', '3', '4', '5'].map(function (v) {
      var txt = v === 'auto' ? 'অটো expiry' : bn(v) + ' মিনিট';
      return '<button type="button" data-exp="' + v + '"' + (choice === v ? ' class="sel"' : '') + '>' + txt + '</button>';
    }).join('');
    var rows = '';
    if (pick.verdicts && pick.verdicts.length) {
      rows = '<div class="fc-verdicts">ক্যান্ডেল স্ক্যান — কোন expiry-তে UP/DOWN:<br>' +
        pick.verdicts.map(function (v) {
          var cls = v.verdict === 'UP' ? 'v-up' : v.verdict === 'DOWN' ? 'v-down' : 'v-wait';
          var txt = v.verdict === 'UP' ? '▲ UP' : v.verdict === 'DOWN' ? '▼ DOWN' : 'অপেক্ষা';
          return bn(v.expiry) + ' মিনিট: <span class="' + cls + '">' + txt + '</span> জোর ' + bn(v.strength) + '%';
        }).join('<br>') + '</div>';
    }
    return '<div class="fc-exp" id="fcExpChips">' + chips + '</div>' + rows;
  }
  function bindExpiryChips(pick) {
    var wrap = document.getElementById('fcExpChips');
    if (!wrap) return;
    wrap.querySelectorAll('button[data-exp]').forEach(function (b) {
      b.addEventListener('click', function () {
        setPref('tradepulse_bot_expiry', b.getAttribute('data-exp'));
        var be = document.getElementById('botExpiry');
        if (be) be.value = b.getAttribute('data-exp');
        if (typeof window.botSettingsChanged === 'function') window.botSettingsChanged();
        var fresh = null;
        try { fresh = window.__tpBot && window.__tpBot.getLastPick(); } catch (e) {}
        showResult(fresh || pick);
        updateLabel(fresh || pick, false);
      });
    });
  }
  function showResult(pick) {
    btn.classList.remove('scanning');
    if (!pick) {
      btn.classList.remove('buy', 'sell');
      openCard(
        '<div class="fc-head"><span>বট ফলাফল</span><button type="button" class="fc-x" aria-label="বন্ধ করো"></button></div>' +
        '<div class="fc-big wait">অপেক্ষা</div>' +
        '<div class="fc-meta">এখন যোগ্য পেয়ার নেই — স্কোর কম / choppy / বড় নিউজ কাছাকাছি। জোর করে দিক দেওয়া হয় না।</div>' +
        '<div class="fc-row"><button type="button" class="fc-go" id="fcRescan">আবার স্ক্যান</button>' +
        '<button type="button" id="fcSettings">সেটিংস</button></div>' +
        '<div class="fc-note">' + esc(dhakaClock()) + ' ঢাকা · সিগন্যাল মানে সম্ভাবনা, গ্যারান্টি না</div>'
      );
    } else {
      var up = pick.dir === 'CALL';
      btn.classList.toggle('buy', up);
      btn.classList.toggle('sell', !up);
      openCard(
        '<div class="fc-head"><span>বট ফলাফল</span><button type="button" class="fc-x" aria-label="বন্ধ করো"></button></div>' +
        '<div class="fc-pair">এখন সেরা মার্কেট: ' + esc(pick.pair) + (pick.type ? ' (' + esc(pick.type) + ')' : '') + '</div>' +
        '<div class="fc-big ' + (up ? 'up' : 'down') + '"><span class="fc-candle ' + (up ? 'up' : 'down') + '"></span>' +
          (up ? '▲ UP · CALL' : '▼ DOWN · PUT') + '</div>' +
        '<div class="fc-meta">Expiry <b>' + bn(pick.exp) + ' মিনিট</b> ট্রেড করো · স্কোর ' + bn(pick.q) + '/১০০' +
          (pick.conf != null ? ' · ইন্ডিকেটর একমত ' + bn(pick.conf) + '%' : '') +
          '<br>' + bn(pick.candidates) + 'টা পেয়ার যোগ্য ছিল · ' + esc(dhakaClock()) + ' ঢাকা</div>' +
        topHtml(pick) + expiryHtml(pick) +
        '<div class="fc-row"><button type="button" class="fc-go" id="fcRescan">আবার স্ক্যান</button>' +
        '<button type="button" id="fcSettings">সেটিংস</button></div>' +
        '<div class="fc-note">আসল অ্যানালাইসিসের সিগন্যাল — তবু গ্যারান্টি না। ট্রেড তোমার নিজের সিদ্ধান্তে, ছোট stake-এ।</div>'
      );
    }
    if (pick) bindExpiryChips(pick);
    var rs = document.getElementById('fcRescan');
    if (rs) rs.addEventListener('click', runScan);
    var st = document.getElementById('fcSettings');
    if (st) st.addEventListener('click', showSettings);
    if (autoCloseTimer) clearTimeout(autoCloseTimer);
    autoCloseTimer = setTimeout(closeCard, 30000);
  }
  function runScan() {
    if (scanning) { showScanning(); return; }
    scanning = true;
    showScanning();
    var finish = function () {
      scanning = false;
      var pick = null;
      try { pick = (window.__tpBot && window.__tpBot.getLastPick) ? window.__tpBot.getLastPick() : null; } catch (e) {}
      showResult(pick);
    };
    if (typeof window.botScanNow === 'function') {
      var p = window.botScanNow();
      if (p && typeof p.then === 'function') p.then(finish, finish);
      else { /* older bot.js: poll until scan flag clears */
        var tries = 0;
        var iv = setInterval(function () {
          tries++;
          var busy = false;
          try { busy = !!(window.__tpBot && window.__tpBot.isScanning && window.__tpBot.isScanning()); } catch (e) {}
          if (!busy || tries > 120) { clearInterval(iv); finish(); }
        }, 500);
      }
    } else finish();
  }

  /* ---------- Settings (double tap) ---------- */
  function showSettings() {
    if (autoCloseTimer) clearTimeout(autoCloseTimer);
    var min = pref('tradepulse_bot_min', '65');
    var ivl = pref('tradepulse_bot_interval', '60');
    var botOn = pref('tradepulse_bot_on', 'off') === 'on';
    function opts(vals, cur, labels) {
      return vals.map(function (v, i) {
        return '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + labels[i] + '</option>';
      }).join('');
    }
    openCard(
      '<div class="fc-head"><span>বট সেটিংস</span><button type="button" class="fc-x" aria-label="বন্ধ করো"></button></div>' +
      '<div class="fc-meta" style="margin-top:8px">এক ট্যাপে স্ক্যান · ডাবল ট্যাপে এই সেটিংস · বাটন টেনে যেকোনো জায়গায় রাখো</div>' +
      '<div class="fc-row">' +
        '<label>সর্বনিম্ন স্কোর <select id="fcMin">' + opts([65, 70, 75, 80], min, ['৬৫', '৭০', '৭৫', '৮০']) + '</select></label>' +
        '<label>অটো স্ক্যান <select id="fcInterval">' + opts([30, 60, 120, 300], ivl, ['৩০ সেকেন্ড', '১ মিনিট', '২ মিনিট', '৫ মিনিট']) + '</select></label>' +
        '<label>Expiry <select id="fcExpiry">' + opts(['auto', '1', '2', '3', '4', '5'], pref('tradepulse_bot_expiry', 'auto'), ['অটো', '১ মিনিট', '২ মিনিট', '৩ মিনিট', '৪ মিনিট', '৫ মিনিট']) + '</select></label>' +
      '</div>' +
      '<div class="fc-row">' +
        '<button type="button" class="fc-go" id="fcScanNow">এখনই স্ক্যান</button>' +
        '<button type="button" id="fcToggleBot">' + (botOn ? 'অটো বট বন্ধ' : 'অটো বট চালু') + '</button>' +
        '<button type="button" id="fcResetPos">↺ বাটন আগের জায়গায়</button>' +
      '</div>' +
      '<div class="fc-note">সেটিংস হোমের বট প্যানেলের সঙ্গেও মিলে যায়। শুধু সিগন্যাল — অটো-ট্রেড নেই, গ্যারান্টি না।</div>'
    );
    function sync() {
      var m = document.getElementById('fcMin'), i = document.getElementById('fcInterval');
      var bm = document.getElementById('botMinScore'), bi = document.getElementById('botInterval');
      var fe = document.getElementById('fcExpiry'), be = document.getElementById('botExpiry');
      if (bm && m) bm.value = m.value;
      if (bi && i) bi.value = i.value;
      if (be && fe) be.value = fe.value;
      if (fe) setPref('tradepulse_bot_expiry', fe.value);
      if (typeof window.botSettingsChanged === 'function') window.botSettingsChanged();
      else { setPref('tradepulse_bot_min', m.value); setPref('tradepulse_bot_interval', i.value); }
    }
    document.getElementById('fcMin').addEventListener('change', sync);
    document.getElementById('fcInterval').addEventListener('change', sync);
    document.getElementById('fcExpiry').addEventListener('change', sync);
    document.getElementById('fcScanNow').addEventListener('click', runScan);
    document.getElementById('fcToggleBot').addEventListener('click', function () {
      if (typeof window.toggleBot === 'function') window.toggleBot();
      showSettings();
    });
    document.getElementById('fcResetPos').addEventListener('click', function () {
      try { localStorage.removeItem('tradepulse_float_pos'); } catch (e) {}
      var p = defaultPos(); place(p.x, p.y);
    });
  }

  /* ---------- Tap / double-tap / drag ---------- */
  var drag = null, tapTimer = null;
  function handleTap() {
    if (tapTimer) { /* second tap within window = double tap */
      clearTimeout(tapTimer); tapTimer = null;
      showSettings();
      return;
    }
    tapTimer = setTimeout(function () { tapTimer = null; runScan(); }, 290);
  }
  btn.addEventListener('pointerdown', function (e) {
    var r = btn.getBoundingClientRect();
    drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY,
             offX: e.clientX - r.left, offY: e.clientY - r.top, moved: false };
    try { btn.setPointerCapture(e.pointerId); } catch (err) {}
  });
  btn.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (isDrag(e.clientX - drag.startX, e.clientY - drag.startY)) drag.moved = true;
    if (drag.moved) place(e.clientX - drag.offX, e.clientY - drag.offY);
  });
  function endPointer(e) {
    if (!drag || e.pointerId !== drag.id) return;
    var wasDrag = drag.moved;
    drag = null;
    if (wasDrag) {
      var r = btn.getBoundingClientRect();
      setPref('tradepulse_float_pos', JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) }));
      return; /* drag never fires a scan */
    }
    if (e.type === 'pointerup') handleTap();
  }
  btn.addEventListener('pointerup', endPointer);
  btn.addEventListener('pointercancel', endPointer);
  btn.addEventListener('click', function (e) {
    if (e.detail === 0) handleTap(); /* keyboard Enter/Space only */
  });
  document.addEventListener('pointerdown', function (e) {
    if (card.classList.contains('open') && !card.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
      closeCard();
    }
  });
  window.addEventListener('resize', function () {
    var r = btn.getBoundingClientRect();
    place(r.left, r.top);
  });

  restorePos();
  window.__tpFloat = { runScan: runScan, showSettings: showSettings, clampPos: clampPos, isDrag: isDrag, updateLabel: updateLabel };
})();
