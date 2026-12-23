"use strict";
/* TradePulse v22 Bot Signal module — additive, bot-style auto signal panel.
   Auto-scans pairs with the app's OWN scanner (scanAll) and shows the best
   pair, BUY/SELL direction, confidence (quality score, NOT win probability),
   expiry and entry countdown. Signal only: NO auto-trading, NO Quotex
   login/account access, NO guarantee. Real data only — no qualifying pair
   means honest "অপেক্ষা", never an invented signal. Quotex only, expiry-based. */
(function () {
  var $b = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function bn(n) { return String(n).replace(/\d/g, function (d) { return '০১২৩৪৫৬৭৮৯'[d]; }); }
  function dhakaClock() {
    try { return new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour12: false }); }
    catch (e) { return new Date().toLocaleTimeString('en-GB', { hour12: false }); }
  }

  /* ---------- Pure pick logic (unit-testable) ---------- */
  function rowToPick(r, candidates) {
    return {
      pair: r.pair,
      dir: r.dir || (r.up ? 'CALL' : 'PUT'),
      q: Math.round(r.q),
      conf: (typeof r.conf === 'number') ? Math.round(r.conf) : null,
      exp: r.exp || 2,
      src: r.src || '',
      rsi: (typeof r.rsi === 'number') ? Math.round(r.rsi) : null,
      type: (typeof marketTypeOf === 'function') ? marketTypeOf(r.pair, r.src, r.target && r.target.kind) : null,
      target: r.target || null,
      candidates: candidates
    };
  }
  function pickTop(rows, minScore, newsMin, n) {
    if (!Array.isArray(rows) || !rows.length) return [];
    if (newsMin != null && Math.abs(newsMin) <= 5) return [];
    var ok = rows.filter(function (r) {
      return r && r.pair && typeof r.q === 'number' && r.q >= minScore && !r.choppy && !r.breakoutBlock;
    });
    ok.sort(function (a, b) { return b.q - a.q; });
    return ok.slice(0, n || 3).map(function (r) { return rowToPick(r, ok.length); });
  }
  function pickBest(rows, minScore, newsMin) {
    var top = pickTop(rows, minScore, newsMin, 1);
    return top.length ? top[0] : null;
  }
  /* Choose expiry from per-expiry candle verdicts (1-5 min).
     choice: 'auto' or 1..5. Auto = strongest verdict matching the
     market direction; none matching = null (honest wait for expiry). */
  function chooseExpiry(verdicts, choice, dir) {
    if (!Array.isArray(verdicts) || !verdicts.length) return null;
    var want = dir === 'CALL' ? 'UP' : 'DOWN';
    if (choice && choice !== 'auto') {
      var row = verdicts.filter(function (v) { return v.expiry === +choice; })[0];
      return row || null;
    }
    var match = verdicts.filter(function (v) { return v.verdict === want; });
    if (!match.length) return null;
    match.sort(function (a, b) { return b.strength - a.strength; });
    return match[0];
  }
  function entryCountdownSec(nowMs) {
    var period = 60000;
    return Math.max(0, Math.ceil((period - (nowMs % period)) / 1000));
  }

  /* ---------- State ---------- */
  var botOn = false, scanning = false, scanTimer = null, nextScanAt = 0, lastPick = null, lastTop = [], lastScanDoneAt = 0;
  var logLines = [];
  function pref(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function setPref(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function minScore() { var el = $b('botMinScore'); return el ? (+el.value || 65) : 65; }
  function intervalSec() { var el = $b('botInterval'); return el ? (+el.value || 60) : 60; }
  function expiryChoice() { var el = $b('botExpiry'); return el ? el.value : pref('tradepulse_bot_expiry', 'auto'); }
  function emitUpdate() {
    try {
      window.dispatchEvent(new CustomEvent('tp-bot-update', {
        detail: { pick: lastPick, top: lastTop, scanning: scanning, botOn: botOn }
      }));
    } catch (e) {}
  }

  function log(msg) {
    logLines.unshift('[' + dhakaClock() + '] ' + msg);
    logLines = logLines.slice(0, 5);
    var el = $b('botLog');
    if (el) el.innerHTML = logLines.map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('');
  }

  function render() {
    var status = $b('botStatus'), big = $b('botBig'), pair = $b('botPair'),
        meta = $b('botMeta'), bar = $b('botConfBar'), conf = $b('botConf'),
        card = $b('botCard'), btn = $b('botToggle');
    if (!big) return;
    if (btn) btn.innerHTML = tpIcon(botOn ? 'stop' : 'play') + (botOn ? ' বট বন্ধ করো' : ' বট চালু করো');
    if (status) {
      status.textContent = scanning ? 'স্ক্যান চলছে…' :
        botOn ? 'বট চালু — অটো স্ক্যান হচ্ছে' : 'বট বন্ধ';
      status.className = 'bot-status ' + (scanning ? 'scan' : botOn ? 'on' : 'off');
    }
    if (card) card.className = 'bot-card' + (lastPick ? (lastPick.dir === 'CALL' ? ' hot-buy' : ' hot-sell') : '');
    if (!lastPick) {
      big.className = 'bot-big wait';
      big.textContent = scanning ? 'স্ক্যান চলছে…' : 'অপেক্ষা';
      if (pair) pair.textContent = botOn || lastScanDoneAt ? 'এখন ভালো পেয়ার নেই' : 'বট চালু করলেই অটো স্ক্যান শুরু হবে';
      if (meta) meta.textContent = lastScanDoneAt
        ? 'স্কোর ' + bn(minScore()) + '+ পেয়ার পেলেই এখানে BUY/SELL দেখাবে'
        : 'সেরা পেয়ার · BUY/SELL · কাউন্টডাউন এখানেই আসবে';
      if (bar) bar.style.width = '0%';
      if (conf) conf.textContent = 'কনফিডেন্স —';
      return;
    }
    var buy = lastPick.dir === 'CALL';
    big.className = 'bot-big ' + (buy ? 'buy' : 'sell');
    big.textContent = buy ? '▲ BUY · CALL' : '▼ SELL · PUT';
    if (pair) pair.textContent = lastPick.pair + (lastPick.type ? ' (' + lastPick.type + ')' : '');
    if (meta) meta.textContent = 'এখন সেরা মার্কেট · Expiry ' + bn(lastPick.exp) + ' মিনিট' +
      (lastPick.expVerdict ? ' · ক্যান্ডেল রায় ' + (lastPick.expVerdict === 'UP' ? '▲ UP' : lastPick.expVerdict === 'DOWN' ? '▼ DOWN' : 'অপেক্ষা') : '') +
      ' · ' + (lastPick.src ? lastPick.src + ' ডেটা · ' : '') + bn(lastPick.candidates) + 'টা পেয়ার যোগ্য';
    var topEl = $b('botTop');
    if (topEl) {
      topEl.innerHTML = lastTop.length
        ? '<div class="bot-top-head">'+tpIcon('check')+' এখন ভালো চলছে এমন মার্কেট</div>' + lastTop.map(function (t, i) {
            return '<div class="bot-top-row"><span>#' + bn(i + 1) + ' ' + esc(t.pair) + (t.type ? ' (' + esc(t.type) + ')' : '') + '</span>' +
              '<b class="' + (t.dir === 'CALL' ? 'up' : 'down') + '">' + (t.dir === 'CALL' ? '▲ UP·CALL' : '▼ DOWN·PUT') + '</b>' +
              '<span>স্কোর ' + bn(t.q) + '</span></div>';
          }).join('')
        : '';
    }
    if (bar) { bar.style.width = Math.min(100, lastPick.q) + '%'; bar.className = buy ? 'buy' : 'sell'; }
    if (conf) conf.textContent = 'কনফিডেন্স (কোয়ালিটি স্কোর) ' + bn(lastPick.q) + '/১০০' +
      (lastPick.conf != null ? ' · ইন্ডিকেটর একমত ' + bn(lastPick.conf) + '%' : '') + ' — জয়ের সম্ভাবনা না';
  }

  function tickCountdown() {
    var cd = $b('botCountdown'), ns = $b('botNextScan');
    if (cd) {
      var s = entryCountdownSec(Date.now());
      cd.textContent = 'পরের ক্যান্ডেল শেষ হতে ' + bn(Math.floor(s / 60)) + ':' + bn(String(s % 60).padStart(2, '0'));
      cd.className = 'bot-count' + (s <= 15 && lastPick ? ' soon' : '');
    }
    if (ns) {
      if (!botOn) ns.textContent = '';
      else if (scanning) ns.textContent = 'স্ক্যান চলছে…';
      else {
        var left = Math.max(0, Math.ceil((nextScanAt - Date.now()) / 1000));
        ns.textContent = 'পরের অটো স্ক্যান ' + bn(left) + ' সেকেন্ডে';
      }
    }
  }

  function scheduleNext() {
    if (scanTimer) clearTimeout(scanTimer);
    if (!botOn) return;
    nextScanAt = Date.now() + intervalSec() * 1000;
    scanTimer = setTimeout(runBotScan, intervalSec() * 1000);
  }

  /* Fetch the best pair's own 1m+5m candles and scan every expiry
     minute (1-5) for UP/DOWN — real candles only, honest WAIT rows. */
  function enrichPick(pick) {
    if (!pick) return Promise.resolve(null);
    var t = pick.target;
    var fetchPair = function () {
      if (!t) return Promise.resolve([null, null]);
      if (t.kind === 'otc' && typeof fetchOtcCandlesFor === 'function') {
        return Promise.all([fetchOtcCandlesFor(t.o.otc, '1'), fetchOtcCandlesFor(t.o.otc, '5')]);
      }
      if (t.kind === 'bin' && typeof fetchCandlesFor === 'function') {
        return Promise.all([fetchCandlesFor(t.p, '1'), fetchCandlesFor(t.p, '5')]);
      }
      return Promise.resolve([null, null]);
    };
    return fetchPair().then(function (cs) {
      var c1 = cs[0], c5 = cs[1];
      if (typeof expiryHorizon === 'function' && typeof expiryVerdicts === 'function') {
        var h1 = expiryHorizon(c1), h5 = expiryHorizon(c5);
        var newsMin = null;
        try { newsMin = (typeof newsProximity === 'function') ? newsProximity() : null; } catch (e) {}
        pick.verdicts = expiryVerdicts({ hasData: !!(h1 || h5), h1: h1, h5: h5, newsMin: newsMin, delta: null });
        var chosen = chooseExpiry(pick.verdicts, expiryChoice(), pick.dir);
        if (chosen) {
          pick.exp = chosen.expiry;
          pick.expVerdict = chosen.verdict;
          pick.expStrength = chosen.strength;
        } else {
          pick.expVerdict = 'WAIT';
          pick.expStrength = 0;
        }
      }
      return pick;
    }).catch(function () { return pick; });
  }

  function runBotScan() {
    if (scanning) return Promise.resolve();
    scanning = true; render(); tickCountdown(); emitUpdate();
    log('স্ক্যান শুরু — সব পেয়ার যাচাই হচ্ছে');
    var done = function () {
      var rows = [];
      try { rows = (typeof lastScanRows !== 'undefined' && Array.isArray(lastScanRows)) ? lastScanRows : []; } catch (e) {}
      var newsMin = null;
      try { newsMin = (typeof newsProximity === 'function') ? newsProximity() : null; } catch (e) {}
      var prev = lastPick ? lastPick.pair + lastPick.dir + lastPick.exp : '';
      lastTop = pickTop(rows, minScore(), newsMin, 3);
      var pick = lastTop.length ? lastTop[0] : null;
      return enrichPick(pick).then(function (enriched) {
        scanning = false; lastScanDoneAt = Date.now();
        lastPick = enriched;
        if (lastPick) {
          log('সেরা মার্কেট: ' + lastPick.pair + ' ' + (lastPick.dir === 'CALL' ? 'UP·CALL' : 'DOWN·PUT') +
              ' · স্কোর ' + lastPick.q + ' · expiry ' + lastPick.exp + 'মি' +
              (lastPick.expVerdict ? ' · ক্যান্ডেল রায় ' + lastPick.expVerdict : ''));
          if (prev !== lastPick.pair + lastPick.dir + lastPick.exp &&
              pref('tradepulse_notif', 'off') === 'on' && 'Notification' in window &&
              Notification.permission === 'granted' && document.hidden) {
            try {
              new Notification('TradePulse — এখন সেরা মার্কেট', {
                body: lastPick.pair + ' ' + (lastPick.dir === 'CALL' ? 'UP · CALL' : 'DOWN · PUT') +
                      ' · expiry ' + lastPick.exp + ' মিনিট · স্কোর ' + lastPick.q + ' (গ্যারান্টি না)'
              });
            } catch (e) {}
          }
        } else {
          log(rows.length ? 'ভালো পেয়ার নেই — অপেক্ষা (স্কোর ' + minScore() + '+ লাগবে)'
                          : 'লাইভ ডেটা পাওয়া যায়নি — ইন্টারনেট / OTC key চেক করো');
        }
        render(); tickCountdown(); scheduleNext(); emitUpdate();
      });
    };
    if (typeof scanAll === 'function') {
      return Promise.resolve().then(scanAll).then(done, done);
    }
    return done();
  }

  var root = (typeof window !== 'undefined') ? window : {};
  root.toggleBot = function () {
    botOn = !botOn;
    setPref('tradepulse_bot_on', botOn ? 'on' : 'off');
    if (botOn) { log('বট চালু — অটো স্ক্যান শুরু'); runBotScan(); }
    else {
      if (scanTimer) clearTimeout(scanTimer);
      log('বট বন্ধ');
    }
    render(); tickCountdown();
  };
  root.botScanNow = function () { return runBotScan(); };
  root.botSettingsChanged = function () {
    setPref('tradepulse_bot_min', String(minScore()));
    setPref('tradepulse_bot_interval', String(intervalSec()));
    setPref('tradepulse_bot_expiry', String(expiryChoice()));
    if (lastPick && lastPick.verdicts) {
      var chosen = chooseExpiry(lastPick.verdicts, expiryChoice(), lastPick.dir);
      if (chosen) { lastPick.exp = chosen.expiry; lastPick.expVerdict = chosen.verdict; lastPick.expStrength = chosen.strength; }
      else { lastPick.expVerdict = 'WAIT'; lastPick.expStrength = 0; }
    }
    emitUpdate();
    if (botOn && !scanning) scheduleNext();
    render();
  };

  function init() {
    var ms = $b('botMinScore'), iv = $b('botInterval'), ex = $b('botExpiry');
    if (ms) ms.value = pref('tradepulse_bot_min', '65');
    if (iv) iv.value = pref('tradepulse_bot_interval', '60');
    if (ex) ex.value = pref('tradepulse_bot_expiry', 'auto');
    /* v22: auto ON by default — best market shows itself; Master can turn off */
    botOn = pref('tradepulse_bot_on', 'on') === 'on';
    render(); tickCountdown();
    setInterval(tickCountdown, 1000);
    if (botOn) runBotScan();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
  if (typeof window !== 'undefined') window.__tpBot = { pickBest: pickBest, pickTop: pickTop, chooseExpiry: chooseExpiry, entryCountdownSec: entryCountdownSec,
    getLastPick: function () { return lastPick; },
    getTop: function () { return lastTop; },
    isOn: function () { return botOn; },
    isScanning: function () { return scanning; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = { pickBest: pickBest, pickTop: pickTop, chooseExpiry: chooseExpiry, entryCountdownSec: entryCountdownSec };
})();
